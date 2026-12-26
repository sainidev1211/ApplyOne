import React, { useState, useRef, useEffect } from 'react';
import { Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import { Menu, Bell, Sun, Moon, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuthStore } from '@/store/authStore';
import { ROUTES } from '@/config/appConfig';
import { useTheme } from '@/design-system/ThemeProvider';
import { usersApi,planAssistantApi,type ServiceAccess } from '@/services/api/apiClient';
import { Container } from '@/components/ui/Container';
import { Logo } from '@/components/shared/Logo';

export function DashboardLayout() {
  const { user, profile, signOut } = useAuthStore();
  const { isDark, setTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const mainRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    const container=mainRef.current;
    if(!container)return;
    const id=location.hash.slice(1);
    if(!id){container.scrollTo({top:0});return;}
    if(!/^[a-z0-9-]+$/i.test(id))return;
    const scroll=()=>{
      const target=document.getElementById(id);
      if(!target||!container.contains(target))return false;
      target.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
      return true;
    };
    if(scroll())return;
    // Lazy routes and account loading may render the target after navigation.
    const observer=new MutationObserver(()=>{if(scroll())observer.disconnect();});
    observer.observe(container,{childList:true,subtree:true});
    const timer=window.setTimeout(()=>observer.disconnect(),5000);
    return()=>{observer.disconnect();window.clearTimeout(timer);};
  },[location.pathname,location.hash]);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);

  const [notifications, setNotifications] = useState<any[]>([]);
  const [serviceAccess,setServiceAccess]=useState<ServiceAccess|null>(null);
  useEffect(()=>{let alive=true;setServiceAccess(null);if(user)planAssistantApi.access(true).then(v=>{if(alive)setServiceAccess(v)}).catch(()=>{});return()=>{alive=false};},[user?.id,location.pathname]);

  useEffect(() => {
    async function checkSubAndNotifs() {
      try {
        const [dash] = await Promise.allSettled([usersApi.getDashboard()]);
        if (dash.status === 'fulfilled' && dash.value && (dash.value as any).notifications) {
          const realNotifs = (dash.value as any).notifications.map((n: any) => ({
            id: n.id || Math.random().toString(),
            title: n.title,
            description: n.message,
            time: n.createdAt ? new Date(n.createdAt).toLocaleDateString() : 'Recent',
            unread: !n.read,
          }));
          if (realNotifs.length > 0) {
            setNotifications(realNotifs);
          } else {
            setNotifications([
              {
                id: '1',
                title: 'Welcome to ApplyOne',
                description: 'Your account is connected. Keep your profile and application preferences up to date.',
                time: 'Recent',
                unread: false,
              }
            ]);
          }
        }
      } catch {
        // Notifications are optional and do not block the workspace.
      }
    }
    checkSubAndNotifs();
  }, []);

  const unreadCount = notifications.filter((n) => n.unread).length;

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownOpen && dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
      if (notificationsOpen && notificationsRef.current && !notificationsRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [dropdownOpen, notificationsOpen]);

  const handleLogout = async () => {
    await signOut();
    navigate(ROUTES.HOME);
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .substring(0, 2);
  };

  const sidebarLinks = [
    { label: 'Home', href: ROUTES.HOME },
    { label: 'Overview', href: ROUTES.DASHBOARD },
    { label: 'Manual Apply', href: ROUTES.MANUAL_APPLY },
    { label: serviceAccess?.paid?'Automation':'Automation (paid)', href: serviceAccess?.paid?ROUTES.AUTOMATION:ROUTES.SUBSCRIPTIONS },
    ...(!serviceAccess?.paid?[{label:'Agent history',href:ROUTES.AUTOMATION}]:[]),
    { label: 'Resume evaluator', href: ROUTES.ATS_CHECKER },
    { label: 'Plans & billing', href: ROUTES.SUBSCRIPTIONS },
    { label: 'Help & support', href: ROUTES.SUPPORT },
    { label: 'Settings', href: ROUTES.SETTINGS },
  ];

  return (
    <div className="flex h-screen bg-bg-light dark:bg-bg-dark overflow-hidden transition-colors duration-300">
      {/* Sidebar for Desktop */}
      <aside className="hidden md:flex md:flex-col md:w-56 shrink-0 border-r border-border-light dark:border-border-dark bg-white dark:bg-card-dark transition-colors duration-300">
        <div className="h-16 flex items-center px-6 border-b border-border-light dark:border-border-dark">
          <Link to={ROUTES.HOME}>
            <Logo textClass="text-lg" />
          </Link>
        </div>

        <div className="mx-3 my-2 rounded-lg border p-3 text-xs"><p className="font-bold">{serviceAccess?.plan||'Checking plan…'}{serviceAccess?.paid&&serviceAccess.billingPeriod==='DAY'?' · day pass':''}</p><p className="mt-1 text-text-secondary-light dark:text-text-secondary-dark">{serviceAccess?.limits?`${serviceAccess.limits.matches} matches / ${serviceAccess.limits.matchPeriod} · ${serviceAccess.limits.attempts} attempts / ${serviceAccess.limits.attemptPeriod}`:'Manual apply and resume guidance remain free.'}</p><Link to={ROUTES.SUBSCRIPTIONS} className="text-primary font-semibold underline mt-1 block">{serviceAccess?.paid?'Manage plan':'Explore paid automation'}</Link></div>
        <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto text-left">
          {sidebarLinks.map((link) => (
            <Link
              key={link.label}
              aria-current={location.pathname===link.href?"page":undefined}
              to={link.href}
              className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                (location.pathname === link.href || (link.href !== ROUTES.DASHBOARD && link.href !== ROUTES.HOME && location.pathname.startsWith(link.href + "/")))
                  ? 'bg-blue-50 dark:bg-blue-950/30 text-primary dark:text-blue-400'
                  : 'text-text-secondary-light dark:text-text-secondary-dark hover:bg-bg-alt-light dark:hover:bg-bg-alt-dark hover:text-text-primary-light dark:hover:text-text-primary-dark'
              }`}
            >
              <div className="flex items-center space-x-3">

                <span>{link.label}</span>
              </div>

            </Link>
          ))}
        </nav>

        {/* User profile section in Sidebar */}
        <div className="p-4 border-t border-border-light dark:border-border-dark space-y-4">
          <div className="flex items-center space-x-3">
            <div className="h-9 w-9 rounded-full bg-gradient-to-tr from-blue-500 to-cyan-500 flex items-center justify-center text-white font-semibold shadow-sm">
              {profile?.full_name ? getInitials(profile.full_name) : 'U'}
            </div>
            <div className="flex-1 min-w-0 text-left">
              <p className="text-sm font-semibold text-text-primary-light dark:text-text-primary-dark truncate">
                {profile?.full_name || 'Candidate'}
              </p>
              <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark truncate">
                {profile?.account_type || 'Account'}
              </p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center space-x-2 px-4 py-2 border border-red-200 dark:border-red-900/50 hover:bg-red-50 dark:hover:bg-red-950/20 text-red-600 dark:text-red-400 rounded-lg text-sm font-medium transition-colors cursor-pointer"
          >
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Top Header */}
        <header className="h-16 border-b border-border-light dark:border-border-dark bg-white dark:bg-card-dark flex items-center justify-between px-3 sm:px-5 transition-colors duration-300">
          <div className="flex items-center space-x-3 md:hidden">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-1 rounded-lg border border-border-light dark:border-border-dark text-text-primary-light dark:text-text-primary-dark cursor-pointer"
              aria-label="Toggle navigation drawer"
            >
              <Menu size={20} aria-hidden="true"/>
            </button>
            <span className="font-bold text-lg text-text-primary-light dark:text-text-primary-dark">ApplyOne</span>
          </div>

          <div className="text-sm font-medium text-text-secondary-light dark:text-text-secondary-dark hidden md:block">
            Welcome back, <span className="font-semibold text-text-primary-light dark:text-text-primary-dark">{profile?.full_name || 'Candidate'}</span>
          </div>

          <div className="flex items-center space-x-3">
            {/* Theme Toggle */}
            <button
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              className="p-2 rounded-lg border border-border-light dark:border-border-dark transition-colors text-text-secondary-light dark:text-text-secondary-dark hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label="Toggle color theme"
            >
              {isDark ? <Sun size={18} aria-hidden='true'/> : <Moon size={18} aria-hidden='true'/>}
            </button>

            {/* Notification Menu */}
            <div className="relative" ref={notificationsRef}>
              <button
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                className="p-2 rounded-lg border border-border-light dark:border-border-dark text-text-secondary-light dark:text-text-secondary-dark cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors relative"
                aria-label="Toggle notifications menu"
              >
                <Bell size={18} aria-hidden="true"/>
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white dark:ring-card-dark animate-pulse" />
                )}
              </button>

              <AnimatePresence>
                {notificationsOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-2rem))] bg-white dark:bg-card-dark border border-border-light dark:border-border-dark rounded-xl shadow-xl z-50 overflow-hidden"
                  >
                    <div className="p-4 border-b border-border-light dark:border-border-dark flex items-center justify-between">
                      <span className="font-bold text-sm text-text-primary-light dark:text-text-primary-dark">Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          onClick={handleMarkAllRead}
                          className="text-xs text-primary hover:underline font-semibold"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-64 overflow-y-auto divide-y divide-border-light dark:divide-border-dark/60">
                      {notifications.length > 0 ? (
                        notifications.map((notif) => (
                          <div
                            key={notif.id}
                            className={`p-3.5 text-left text-xs transition-colors hover:bg-bg-alt-light dark:hover:bg-bg-alt-dark ${
                              notif.unread ? 'bg-blue-50/20 dark:bg-blue-950/10' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className={`font-semibold ${notif.unread ? 'text-text-primary-light dark:text-text-primary-dark' : 'text-text-secondary-light dark:text-text-secondary-dark'}`}>
                                {notif.title}
                              </span>
                              <span className="text-[10px] text-slate-400 whitespace-nowrap">{notif.time}</span>
                            </div>
                            <p className="text-text-secondary-light dark:text-text-secondary-dark mt-1 leading-relaxed">
                              {notif.description}
                            </p>
                          </div>
                        ))
                      ) : (
                        <div className="p-4 text-center text-xs text-slate-400">
                          No notifications yet
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Profile Avatar / Dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setDropdownOpen(!dropdownOpen)}
                className="flex items-center space-x-2 focus:outline-none cursor-pointer"
                aria-haspopup="true"
                aria-expanded={dropdownOpen}
              >
                <div className="h-9 w-9 rounded-full bg-gradient-to-tr from-blue-500 to-cyan-500 flex items-center justify-center text-white font-semibold shadow-sm flex-shrink-0">
                  {profile?.full_name ? getInitials(profile.full_name) : 'U'}
                </div>
              </button>

              <AnimatePresence>
                {dropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 10 }}
                    className="absolute right-0 mt-2 w-56 rounded-xl border border-border-light dark:border-border-dark bg-white dark:bg-card-dark shadow-lg py-2 z-50"
                  >
                    <div className="px-4 py-2 border-b border-border-light dark:border-border-dark">
                      <p className="text-sm font-semibold text-text-primary-light dark:text-text-primary-dark">
                        {profile?.full_name || 'My Profile'}
                      </p>
                      <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark truncate">
                        {user?.email || 'user@applyone.com'}
                      </p>
                    </div>
                    <Link
                      to={ROUTES.SUBSCRIPTIONS}
                      onClick={() => setDropdownOpen(false)}
                      className="block w-full px-4 py-2 text-left text-sm text-text-primary-light dark:text-text-primary-dark hover:bg-bg-alt-light dark:hover:bg-bg-alt-dark"
                    >
                      Billing history
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="block w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 cursor-pointer"
                    >
                      Sign out
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Dashboard Pages Scroll view */}
        <main ref={mainRef} className="flex-1 min-w-0 overflow-y-auto bg-bg-alt-light dark:bg-bg-alt-dark p-3 sm:p-5 lg:p-6 transition-colors duration-300">
          <Container clean className="!px-0 max-w-[1440px]">
            <Outlet />
          </Container>
        </main>
      </div>

      {/* Drawer Overlay for Mobile */}
      {sidebarOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />

          <aside className="relative flex flex-col w-[min(16rem,85vw)] bg-white dark:bg-card-dark h-full border-r border-border-light dark:border-border-dark p-4 space-y-6">
            <div className="flex items-center justify-between">
              <span className="font-bold text-lg text-text-primary-light dark:text-text-primary-dark">ApplyOne Menu</span>
              <button className="text-lg cursor-pointer" onClick={() => setSidebarOpen(false)} aria-label="Close navigation"><X size={20}/></button>
            </div>
            <nav className="flex-1 space-y-2 text-left overflow-y-auto">
              {sidebarLinks.map((link) => (
                <Link
                  key={link.label}
              aria-current={location.pathname===link.href?"page":undefined}
                  to={link.href}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    (location.pathname === link.href || (link.href !== ROUTES.DASHBOARD && link.href !== ROUTES.HOME && location.pathname.startsWith(link.href + "/")))
                      ? 'bg-blue-50 dark:bg-blue-950/30 text-primary dark:text-blue-400'
                      : 'text-text-secondary-light dark:text-text-secondary-dark hover:bg-bg-alt-light dark:hover:bg-bg-alt-dark'
                  }`}
                >
                  <div className="flex items-center space-x-3">

                    <span>{link.label}</span>
                  </div>

                </Link>
              ))}
            </nav>
            <div className="pt-4 border-t border-border-light dark:border-border-dark space-y-3">
              <button
                onClick={handleLogout}
                className="w-full flex items-center justify-center space-x-2 px-4 py-2 bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 rounded-lg text-sm font-medium cursor-pointer"
              >
                <span>Sign out</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
