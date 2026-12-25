import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { MainLayout } from '@/layouts/MainLayout';
import { AuthLayout } from '@/layouts/AuthLayout';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { ProtectedRoute, RoleGuard } from './guards';
import { LoadingSpinner } from '@/components/ui/States';
import { useAuthStore } from '@/store/authStore';

// Lazy load pages for chunk optimizations
const NotFound = lazy(() => import('@/pages/NotFound'));
const JobAutomationGuide = lazy(() => import('@/pages/JobAutomationGuide'));
const LandingPage = lazy(() => import('@/pages/LandingPage'));
const Login = lazy(() => import('@/pages/Login'));
const Signup = lazy(() => import('@/pages/Signup'));
const VerifyEmail = lazy(() => import('@/pages/VerifyEmail'));
const ForgotPassword = lazy(() => import('@/pages/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/ResetPassword'));
const CompleteProfile = lazy(() => import('@/pages/CompleteProfile'));
const AuthCallback = lazy(() => import('@/pages/AuthCallback'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const ManualApply = lazy(() => import('@/pages/ManualApply'));
const ManualJobDetails = lazy(() => import('@/pages/jobs/ManualJobDetails'));
const Automation = lazy(() => import('@/pages/Automation'));
const Subscriptions = lazy(() => import('@/pages/Subscriptions'));
const AtsChecker = lazy(() => import('@/pages/AtsChecker'));
const Settings = lazy(() => import('@/pages/Settings'));
const Support = lazy(() => import('@/pages/Support'));
const AdminPanel = lazy(() => import('@/pages/AdminPanel'));
const AdminLogin = lazy(() => import('@/features/admin/AdminLogin'));
const AdminCampaigns = lazy(() => import('@/pages/AdminCampaigns'));
const AdminSubscriptions = lazy(() => import('@/pages/AdminSubscriptions'));
const PrivacyPolicy = lazy(() => import('@/pages/PrivacyPolicy'));
const TermsOfService = lazy(() => import('@/pages/TermsOfService'));
const BlogIndex = lazy(() => import('@/pages/blog/BlogIndex'));
const BlogPost = lazy(() => import('@/pages/blog/BlogPost'));
const JobsDirectory = lazy(() => import('@/pages/jobs/JobsDirectory'));
const ProgrammaticJobPage = lazy(() => import('@/pages/jobs/ProgrammaticJobPage'));

function UserDashboardOnly({ children }: { children: React.ReactNode }) {
  const profile = useAuthStore((state) => state.profile);
  if (profile?.role?.toUpperCase() === 'ADMIN') {
    return <Navigate to="/portal-access" replace />;
  }
  return <>{children}</>;
}

export function AppRoutes() {
  const location = useLocation();
  const separate = import.meta.env.VITE_LOCAL_PORTALS === 'true';
  const adminPort = window.location.port === '3001';
  const adminPath = /^\/(portal-access|admin(?:-login)?)(?:\/|$)/.test(location.pathname);
  if (separate && adminPort && !adminPath) return <Navigate to="/portal-access/login" replace />;
  if (separate && !adminPort && adminPath) return <Navigate to="/login" replace />;
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-bg-light dark:bg-bg-dark transition-colors duration-300">
          <LoadingSpinner label="Loading application modules..." />
        </div>
      }
    >
      <Routes>
        {/* Marketing Layout Wrapper */}
        <Route element={<MainLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<TermsOfService />} />
          {/* SEO & Knowledge Surface Area Routes */}
          <Route path="/blog" element={<BlogIndex />} />
          <Route path="/blog/:slug" element={<BlogPost />} />
          <Route path="/jobs" element={<JobsDirectory />} />
          <Route path="/job-application-automation" element={<JobAutomationGuide />} />
          <Route path="/jobs/:city/:role" element={<ProgrammaticJobPage />} />
          <Route path="/internships/:city" element={<ProgrammaticJobPage isInternship />} />
        </Route>

        {/* Authentication Card Layout Wrapper */}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/complete-profile" element={<CompleteProfile />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
        </Route>

        {/* Secret Admin Authentication */}
        <Route path="/portal-access/login" element={<AdminLogin />} />
        <Route path="/admin-login" element={<AdminLogin />} />

        {/* Dashboard Shell Wrapper locked behind Protected Guard */}
        <Route
          element={
            <ProtectedRoute>
              <UserDashboardOnly><DashboardLayout /></UserDashboardOnly>
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/dashboard/manual" element={<ManualApply />} />
          <Route path="/dashboard/manual/:jobId" element={<ManualJobDetails />} />
          <Route path="/dashboard/automation" element={<Automation />} />
          <Route path="/dashboard/subscriptions" element={<Subscriptions />} />
          <Route path="/dashboard/ats-checker" element={<AtsChecker />} />
          <Route path="/dashboard/settings" element={<Settings />} />
          <Route path="/dashboard/support" element={<Support />} />
        </Route>

        {/* Executive Admin Management Portal */}
        <Route
          path="/portal-access"
          element={
            <ProtectedRoute>
              <RoleGuard allowedRoles={['ADMIN']}>
                <AdminPanel />
              </RoleGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <RoleGuard allowedRoles={['ADMIN']}>
                <AdminPanel />
              </RoleGuard>
            </ProtectedRoute>
          }
        />
        <Route path="/admin/campaigns" element={<ProtectedRoute><RoleGuard allowedRoles={['ADMIN']}><AdminCampaigns /></RoleGuard></ProtectedRoute>} />
        <Route path="/admin/campaigns/:id" element={<ProtectedRoute><RoleGuard allowedRoles={['ADMIN']}><AdminCampaigns /></RoleGuard></ProtectedRoute>} />
        <Route path="/admin/subscriptions" element={<ProtectedRoute><RoleGuard allowedRoles={['ADMIN']}><AdminSubscriptions /></RoleGuard></ProtectedRoute>} />
        <Route path="/admin/subscriptions/:id" element={<ProtectedRoute><RoleGuard allowedRoles={['ADMIN']}><AdminSubscriptions /></RoleGuard></ProtectedRoute>} />

        {/* Keep invalid URLs distinguishable from the homepage, including client navigation. */}
        <Route element={<MainLayout />}><Route path="*" element={<NotFound />} /></Route>
      </Routes>
    </Suspense>
  );
}
export default AppRoutes;
