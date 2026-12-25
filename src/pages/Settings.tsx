import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ROUTES } from '@/config/appConfig';
import { useAuthStore } from '@/store/authStore';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Checkbox } from '@/components/ui/Checkbox';
import { SEO } from '@/components/shared/SEO';
import { toast } from '@/store/toastStore';
import { motion } from 'framer-motion';
import { usersApi, authApi, operationalSheetsApi, type OperationalSheetsConsent } from '@/services/api/apiClient';

type SettingsTab = 'personal' | 'preferences' | 'security';

export default function Settings() {
  const { profile, user, updateProfile, signOut } = useAuthStore();
  const navigate=useNavigate();
  const [activeTab, setActiveTab] = useState<SettingsTab>('personal');
  const [saving, setSaving] = useState(false);
  const [profileLoading, setProfileLoading] = useState(true);

  // --- Personal Details State (initialized from live profile) ---
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [accountType, setAccountType] = useState('Student');
  const [bio, setBio] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [education,setEducation]=useState('');
  const [qualifications,setQualifications]=useState('');
  const [skills,setSkills]=useState('');
  const [experienceYears,setExperienceYears]=useState('');
  const [currentCompany,setCurrentCompany]=useState('');
  const [currentPosition,setCurrentPosition]=useState('');
  const [country,setCountry]=useState('');
  const [city,setCity]=useState('');
  const [noticePeriodDays,setNoticePeriodDays]=useState('');
  const [workAuthorization,setWorkAuthorization]=useState('');
  const [industries,setIndustries]=useState('');
  const [sponsorship,setSponsorship]=useState<boolean|null>(null);
  const [loadError,setLoadError]=useState('');
  const [sheetConsent,setSheetConsent]=useState<OperationalSheetsConsent|null>(null);
  const [sheetError,setSheetError]=useState('');
  const [sheetBusy,setSheetBusy]=useState(false);
  useEffect(()=>{let live=true;operationalSheetsApi.consent().then(x=>{if(live)setSheetConsent(x)}).catch(()=>{if(live)setSheetError('Operational sharing status unavailable.')});return()=>{live=false};},[]);
  const changeSheetConsent=async(enabled:boolean)=>{
    if(!sheetConsent||sheetBusy)return;
    if(enabled&&!window.confirm(sheetConsent.notice))return;
    setSheetBusy(true);setSheetError('');
    try{setSheetConsent(await operationalSheetsApi.setConsent(enabled,sheetConsent.noticeVersion));}
    catch(e){setSheetError((e as Error).message);}
    finally{setSheetBusy(false);}
  };

  // --- Security State ---
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  // --- Preferences State ---
  const [dailyAlerts, setDailyAlerts] = useState(true);
  const [minSalary, setMinSalary] = useState('');
  const [prefLoading, setPrefLoading] = useState(false);

  // Load authoritative profile, failing closed on read errors
  useEffect(() => {
    const load = async () => {
      setProfileLoading(true);
      try {
        const liveProfile = await usersApi.getProfile();
        setFullName(liveProfile.fullName || profile?.full_name || '');
        setPhone(liveProfile.phone || profile?.phone || '');
        setAccountType(liveProfile.accountType || profile?.account_type || 'Professional');
        setBio((liveProfile as any).bio || '');
        setLinkedinUrl((liveProfile as any).linkedinUrl || '');
        setGithubUrl(liveProfile.githubUrl || '');
        setEducation(liveProfile.education || '');
        setQualifications(liveProfile.qualifications || '');
        setSkills((liveProfile.skills || []).join(', '));
        setExperienceYears(liveProfile.experienceYears==null?'':String(liveProfile.experienceYears));
        setCurrentCompany(liveProfile.currentCompany||'');
        setCurrentPosition(liveProfile.currentPosition||'');
        setCountry(liveProfile.country||'');
        setCity(liveProfile.city||'');
        setNoticePeriodDays(liveProfile.noticePeriodDays==null?'':String(liveProfile.noticePeriodDays));
        setWorkAuthorization(liveProfile.workAuthorization||'');
        setLoadError('');
      } catch (err: any) {
        setLoadError('Could not load your current saved profile. Refresh before editing.');
        setFullName(profile?.full_name || '');
        setPhone(profile?.phone || '');
        setAccountType(profile?.account_type || 'Professional');
        setBio('');
        setLinkedinUrl('');
        setGithubUrl('');
      } finally {
        setProfileLoading(false);
      }
    };

    const loadPrefs = async () => {
      try {
        const prefs = await usersApi.getPreferences?.();
        if (prefs) {
          setDailyAlerts((prefs as any).dailyEmailAlerts ?? true);
          setMinSalary(String((prefs as any).minimumSalary ?? ''));
          setIndustries(((prefs as any).preferredIndustries||[]).join(', '));
          setSponsorship(typeof (prefs as any).visaSponsorshipNeeded==='boolean'?(prefs as any).visaSponsorshipNeeded:null);
        }
      } catch {
        setLoadError('Could not read your current preferences. Refresh before editing.');
      }
    };

    load();
    loadPrefs();
  }, [profile]);

  // Save authoritative profile first, then update local account state
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      toast.error('Full name cannot be blank.', 'Input Error');
      return;
    }

    setSaving(true);
    try {
      const updated = await usersApi.updateProfile({
        fullName,
        phone: phone || null,
        accountType,
        bio: bio || null,
        linkedinUrl: linkedinUrl || null,
        githubUrl: githubUrl || null,
        education, qualifications,
        skills:skills.split(',').map(x=>x.trim()).filter(Boolean),
        experienceYears:experienceYears===''?null:Number(experienceYears),
        currentCompany,currentPosition,country,city,
        noticePeriodDays:noticePeriodDays===''?null:Number(noticePeriodDays),
        workAuthorization,
      } as any);

      await updateProfile({ full_name: updated.fullName, phone: updated.phone, account_type: updated.accountType as any });
      toast.success('Your profile changes have been saved.', 'Profile Updated');
    } catch (err: any) {
      toast.error(err.message || 'Profile was not saved.', 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  // Handle Password Change — calls backend change-password endpoint
  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.error('Please fill in all password fields.', 'Input Error');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New passwords do not match.', 'Match Error');
      return;
    }
    if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      toast.error('Password does not meet validation criteria.', 'Complexity Failure');
      return;
    }

    setPasswordLoading(true);
    try {
      await authApi.changePassword(currentPassword, newPassword);
      toast.success('Password updated. Sign in again to continue.', 'Credentials Reset');
      await signOut(); navigate(ROUTES.LOGIN,{replace:true});
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      toast.error(err.message || 'Failed to update password. Verify your current password.', 'Reset Failed');
    } finally {
      setPasswordLoading(false);
    }
  };

  // Handle Preferences Save — persists to backend
  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrefLoading(true);
    try {
      await usersApi.updatePreferences?.({
      dailyEmailAlerts: dailyAlerts,
      minimumSalary: minSalary===''?null:Number(minSalary),
      preferredIndustries:industries.split(',').map(x=>x.trim()).filter(Boolean),
      visaSponsorshipNeeded:sponsorship,
      } as any);
      toast.success('Preferences updated successfully.', 'Preferences Saved');
    } catch (err: any) {
      toast.error(err.message || 'Failed to save preferences.', 'Save Failed');
    } finally {
      setPrefLoading(false);
    }
  };


  return (
    <>
      <SEO title="User Settings" description="Modify your candidate account details, settings, and credentials." />
      <div className="space-y-8 text-left max-w-4xl mx-auto">

        {/* Page Header */}
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-text-primary-light dark:text-text-primary-dark">
            Account Settings
          </h1>
          <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-1">
            Manage your personal profile details, authentication password, and automation dispatch parameters.
          </p>
        </div>

        {/* Setting View Container */}
        <div className="flex flex-col md:flex-row gap-8 items-start">

          {/* Side Menu Tab Selector */}
          <Card className="w-full md:w-64 p-3 border border-border-light dark:border-border-dark bg-white dark:bg-card-dark flex flex-row md:flex-col gap-1.5 overflow-x-auto md:overflow-visible shadow-sm">
            {(['personal', 'preferences', 'security'] as SettingsTab[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex items-center space-x-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors w-full cursor-pointer text-left ${
                  activeTab === tab
                    ? 'bg-blue-50 dark:bg-blue-950/30 text-primary dark:text-blue-400'
                    : 'text-text-secondary-light dark:text-text-secondary-dark hover:bg-bg-alt-light dark:hover:bg-bg-alt-dark'
                }`}
              >
                <span>{tab === 'personal' ? '👤' : tab === 'security' ? '🔐' : '⚙️'}</span>
                <span>{tab === 'personal' ? 'Personal Details' : tab === 'security' ? 'Security' : 'Preferences'}</span>
              </button>
            ))}
          </Card>

          {/* Form Content Area */}
          <div className="flex-1 w-full">

            {activeTab==='security'&&<Card className="p-6 space-y-4"><h2 className="text-xl font-bold">Change password</h2><p className="text-sm">Changing your password signs you out of previous sessions. Google-only accounts sign in using Google.</p><form className="space-y-4" onSubmit={handleUpdatePassword}><Input label="Current password" type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} required/><Input label="New password" type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} required/><Input label="Confirm new password" type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required/><Button type="submit" loading={passwordLoading}>Change password</Button></form></Card>}
            {/* TAB 1: PERSONAL DETAILS */}
            {activeTab === 'personal' && (
              <Card className="p-6 md:p-8 border border-border-light dark:border-border-dark bg-white dark:bg-card-dark shadow-md text-left">
                <div className="border-b border-border-light dark:border-border-dark pb-4 mb-6">
                  <h3 className="text-lg font-bold text-text-primary-light dark:text-text-primary-dark">
                    Personal Details
                  </h3>
                  <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark mt-0.5">
                    Changes are saved directly to your account profile in the database.
                  </p>
                </div>

                {loadError && <p role="alert" className="text-sm text-red-700 mb-3">{loadError}</p>}
                {profileLoading ? (
                  <div className="flex items-center gap-3 py-8">
                    <div className="h-5 w-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                    <span className="text-sm text-text-secondary-light dark:text-text-secondary-dark">Loading profile...</span>
                  </div>
                ) : (
                  <form onSubmit={handleSaveProfile} className="space-y-5">
                    <Input
                      label="Full Name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Alex Johnson"
                      id="fullName"
                      required
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <Input
                        label="Email Address (Linked)"
                        value={user?.email || ''}
                        id="email"
                        disabled
                        placeholder="user@example.com"
                      />
                      <Input
                        label="Phone Number"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="e.g. +91 98765 43210"
                        id="phone"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-sm font-semibold text-text-primary-light dark:text-text-primary-dark">Bio</label>

                      </div>
                      <Input
                        label=""
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="A brief professional summary..."
                        id="bio"
                      />
                      <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark mt-1">
                        Write a short, factual professional summary based on your experience.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <Input
                        label="LinkedIn URL"
                        value={linkedinUrl}
                        onChange={(e) => setLinkedinUrl(e.target.value)}
                        placeholder="https://linkedin.com/in/..."
                        id="linkedinUrl"
                      />
                      <Input
                        label="GitHub URL"
                        value={githubUrl}
                        onChange={(e) => setGithubUrl(e.target.value)}
                        placeholder="https://github.com/..."
                        id="githubUrl"
                      />
                    </div>

                    <fieldset className="border-t border-border-light dark:border-border-dark pt-5 space-y-4">
                      <legend className="font-semibold text-sm">Confirmed career information</legend>
                      <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Only enter information you know to be true. Leave unknown facts blank; the agent will request clarification when needed.</p>
                      <Input label="Education" value={education} onChange={e=>setEducation(e.target.value)} maxLength={2000}/>
                      <Input label="Qualifications and certifications" value={qualifications} onChange={e=>setQualifications(e.target.value)} maxLength={2000}/>
                      <Input label="Confirmed skills (comma-separated)" value={skills} onChange={e=>setSkills(e.target.value)} maxLength={3200}/>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Input label="Professional experience (years)" type="number" min={0} max={80} step="0.1" value={experienceYears} onChange={e=>setExperienceYears(e.target.value)}/>
                        <Input label="Notice period (days)" type="number" min={0} max={730} value={noticePeriodDays} onChange={e=>setNoticePeriodDays(e.target.value)}/>
                        <Input label="Current or recent company" value={currentCompany} onChange={e=>setCurrentCompany(e.target.value)}/>
                        <Input label="Current or recent role" value={currentPosition} onChange={e=>setCurrentPosition(e.target.value)}/>
                        <Input label="Country" value={country} onChange={e=>setCountry(e.target.value)}/>
                        <Input label="City" value={city} onChange={e=>setCity(e.target.value)}/>
                      </div>
                      <Input label="Work authorization (country and conditions)" value={workAuthorization} onChange={e=>setWorkAuthorization(e.target.value)} maxLength={500}/>
                    </fieldset>
                    <div className="space-y-1.5 text-left">
                      <label className="text-xs font-semibold text-text-secondary-light dark:text-text-secondary-dark">
                        Account type
                      </label>
                      <select
                        value={accountType}
                        onChange={(e) => setAccountType(e.target.value as any)}
                        className="w-full h-10 px-3 border border-border-light dark:border-border-dark bg-white dark:bg-card-dark text-sm rounded-lg focus:outline-none focus:ring-2 focus:ring-primary text-text-primary-light dark:text-text-primary-dark cursor-pointer"
                      >
                        <option value="STUDENT">Student</option>
                        <option value="FRESHER">Fresher</option>
                        <option value="PROFESSIONAL">Professional</option>
                      </select>
                    </div>

                    <div className="pt-4 border-t border-border-light dark:border-border-dark flex justify-end">
                      <Button type="submit" variant="gradient" disabled={saving||!!loadError}>
                        {saving ? 'Saving Profile...' : 'Save Changes'}
                      </Button>
                    </div>
                  </form>
                )}
              </Card>
            )}



            {/* TAB 3: PREFERENCES */}
            {activeTab === 'preferences' && (
              <Card className="p-6 md:p-8 border border-border-light dark:border-border-dark bg-white dark:bg-card-dark shadow-md text-left">
                <div className="border-b border-border-light dark:border-border-dark pb-4 mb-6">
                  <h3 className="text-lg font-bold text-text-primary-light dark:text-text-primary-dark">
                    Automation Preferences
                  </h3>
                  <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark mt-0.5">
                    Customize your daily alert dispatches and expected matching parameters.
                  </p>
                </div>

                <form onSubmit={handleSavePreferences} className="space-y-5">
                  <div className="space-y-3.5 pt-2">
                    <Link to={ROUTES.AUTOMATION} className="block text-primary text-sm font-semibold underline">Manage matching and application-agent consent</Link>
                    <div className="rounded-xl border border-border-light dark:border-border-dark p-4 space-y-3">
                      <h4 className="text-sm font-semibold">Private operational workbook</h4>
                      <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">{sheetConsent?.notice||'Operational workbook consent is separate from employer submission consent.'}</p>
                      <p className="text-xs font-medium">{sheetConsent?.configured?'Private integration configured':sheetConsent?'Integration unavailable; no live sync configured':'Checking status…'} · {sheetConsent?.enabled?'Consent enabled':'Not opted in'}</p>
                      {sheetError&&<p role="alert" className="text-xs text-red-700">{sheetError}</p>}
                      {sheetConsent&&<Button type="button" variant="outline" size="sm" disabled={sheetBusy} onClick={()=>changeSheetConsent(!sheetConsent.enabled)}>{sheetConsent.enabled?'Withdraw workbook consent':'Opt in to workbook sharing'}</Button>}
                    </div>
                    <Checkbox
                      label="Receive Daily Email Summaries for New Matches"
                      id="pref-alerts"
                      checked={dailyAlerts}
                      onChange={(e) => setDailyAlerts(e.target.checked)}
                    />
                  </div>

                  <Input
                    label="Minimum Expected Salary Package (₹ / month)"
                    type="number"
                    value={minSalary}
                    onChange={(e) => setMinSalary(e.target.value)}
                    placeholder="e.g. 30000"
                    id="minSalary"
                  />

                  <Input label="Preferred industries (comma-separated)" value={industries} onChange={e=>setIndustries(e.target.value)}/>
                  <label className="block text-sm">Visa sponsorship needed
                    <select className="block mt-1 w-full rounded-lg border p-2 bg-transparent" value={sponsorship===null?'unknown':String(sponsorship)} onChange={e=>setSponsorship(e.target.value==='unknown'?null:e.target.value==='true')}>
                      <option value="unknown">Not specified</option><option value="true">Yes</option><option value="false">No</option>
                    </select>
                  </label>
                  <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">These are personal preferences, not permission to submit applications. Manage specific automation consent separately.</p>
                  {loadError&&<p role="alert" className="text-sm text-red-700">{loadError}</p>}
                  <div className="pt-4 border-t border-border-light dark:border-border-dark flex justify-end">
                    <Button type="submit" variant="gradient" disabled={prefLoading||!!loadError}>
                      {prefLoading ? 'Saving...' : 'Save Preferences'}
                    </Button>
                  </div>
                </form>
              </Card>
            )}

          </div>
        </div>
      </div>
    </>
  );
}
