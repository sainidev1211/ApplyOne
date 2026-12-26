// =============================================================================
// Backend API Client — authenticated HTTP calls using stored JWT
// All requests include the Bearer token from localStorage session.
// =============================================================================

import { getStoredSession } from '@/services/authClient';

import { apiUrl } from '@/config/apiEndpoint';

// ---------------------------------------------------------------------------
// Core fetch wrapper
// ---------------------------------------------------------------------------

async function parseApiJson<T>(res: Response): Promise<T> {
  let body: any;
  try {
    if (!res.headers.get('content-type')?.toLowerCase().includes('application/json')) {
      throw new Error('Non-JSON response');
    }
    body = await res.json();
  } catch {
    throw new Error('The API returned an unexpected response. Please try again later.');
  }

  if (!res.ok) {
    throw new Error(typeof body?.message === 'string' ? body.message : `API error ${res.status}`);
  }

  // Unwrap envelope: { success, data, ... }
  return (body.data ?? body) as T;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const stored = getStoredSession();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (stored?.token) {
    headers['Authorization'] = `Bearer ${stored.token}`;
  }

  const res = await fetch(apiUrl(path), {
    credentials: 'omit',
    ...options,
    headers,
  });

  return parseApiJson<T>(res);
}

async function apiFormData<T>(path: string, formData: FormData): Promise<T> {
  const stored = getStoredSession();
  const headers: Record<string, string> = {};

  if (stored?.token) {
    headers['Authorization'] = `Bearer ${stored.token}`;
  }

  const res = await fetch(apiUrl(path), {
    method: 'POST',
    credentials: 'omit',
    headers,
    body: formData,
  });

  return parseApiJson<T>(res);
}

export interface ServiceAction {key:string;label:string;path:string}
export interface ServiceAccess {plan:string;paid:boolean;authenticated:boolean;billingPeriod?:'DAY'|'MONTH';expiresAt?:string;limits?:{matches:number;attempts:number;matchPeriod:string;attemptPeriod:string}|null;services:ServiceAction[]}
export interface AssistantReply {content:string;plan:string;paid:boolean;actions:ServiceAction[];provider?:'groq'|'assistant';aiPowered?:boolean}
export const planAssistantApi = {
 access: (signedIn:boolean)=>apiFetch<ServiceAccess>(signedIn?'/chat/access':'/chat/public/access'),
 reply: (signedIn:boolean,content:string,messages?:Array<{role:'user'|'assistant';content:string}>)=>apiFetch<AssistantReply>(signedIn?'/chat/assistant':'/chat/public',{method:'POST',body:JSON.stringify({content,...(messages?.length?{messages}:{})})}),
};
// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------
export const subscriptionsApi = {
  getCurrent: () => apiFetch<any>('/subscription'),
  getHistory: () => apiFetch<any[]>('/subscription/history'),
  cancel: (data?: any) => apiFetch<any>('/subscription/cancel', { method: 'POST', body: JSON.stringify(data) }),
};

// ---------------------------------------------------------------------------
// Users / Profile
// ---------------------------------------------------------------------------

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  role: string;
  accountType: string;
  hasExperience: boolean;
  bio: string | null;
  linkedinUrl: string | null;
  githubUrl: string | null;
  portfolioUrl: string | null;
  country: string | null;
  city: string | null;
  education?: string;
  qualifications?: string;
  skills?: string[];
  experienceYears?: number;
  currentCompany?: string;
  currentPosition?: string;
  noticePeriodDays?: number;
  workAuthorization?: string;
  completionPercentage?: number;
  missingFields?: string[];
}

export type ManualApplicationStatus = "SUBMITTED" | "INTERVIEW" | "OFFER" | "REJECTED" | "WITHDRAWN";
export interface ManualApplicationEntry { jobId?:string; company?:string; title?:string; location?:string; applicationUrl?:string; appliedAt?:string; notes?:string; receipt?:string; confirmed:true }
export interface AgentActivityRow { method?:"MANUAL"|"AGENT"; appliedAt?:string|null; manualStatus?:ManualApplicationStatus; notes?:string|null; nextAction?:string|null; reportedReceipt?:string|null; history?:Array<{status:ManualApplicationStatus;at:string}>;key:string; title:string; company:string; location:string; sourceName:string; state:string; reason:string; applicationUrl:string|null; createdAt:string; updatedAt:string; attemptedAt:string|null; submittedAt:string|null; reportedAt:string|null; receipt:string|null}
export interface AgentActivitySummary {manual?:number; rows:AgentActivityRow[];verified:number;reported:number;uncertain:number;pending:number;cancelled:number;attempted:number}
export interface DashboardData {
  agentActivity?:AgentActivitySummary;
  userInfo?: UserProfile;
  currentPlan?: string;
  recommendedPlan?:string|null;
  remainingCredits?: { job: number; ai: number; resume: number; ats: number };
  resumeStatus?: string;
  applicationsCount?: string | number;
  interviewCount?: string | number;
  offerCount?: string | number;
  responsesCount?: string | number;
  rejectedCount?: string | number;
  shortlistedCount?: string | number;
  dashboardMetrics?: {
    applications: string | number;
    responses: string | number;
    interviews: string | number;
    offers: string | number;
    rejected: string | number;
    shortlisted: string | number;
  };
  jobsInProgress?: number;
  recentActivity?: Application[];
  profileCompletion?: number;
  totalApplications?: number;
  activeApplications?: number;
  successRate?: number;
  tier?: string;
  applications?: AdminManagedApplication[];
  applicationsThisWeek?: number;
}

export interface AdminManagedApplication {
  id: string;
  jobTitle: string;
  company: string;
  status: string;
  appliedDate?: string;
  createdAt?: string;
  updatedAt?: string;
  location?: string;
  jobType?: string;
  jobUrl?: string;
  jobReference?: string;
  salary?: string;
  source?: string;
  campaign?: string;
  notes?: string;
  recruiterContact?: string;
  statusHistory?: Array<{ status: string; timestamp: string; note?: string }>;
}

export interface Statistics {
  applications: number;
  interviews: number;
  offers: number;
}

// Coalesce the dashboard shell and page's simultaneous request, scoped to the JWT.
let dashboardRequest: { token:string; promise:Promise<DashboardData> } | null = null;
function fetchDashboard(force=false) {
  const token=getStoredSession()?.token||'';
  if (!force && dashboardRequest?.token===token) return dashboardRequest.promise;
  const promise=apiFetch<DashboardData>('/users/dashboard').finally(()=>{if(dashboardRequest?.promise===promise)dashboardRequest=null;});
  dashboardRequest={token,promise};return promise;
}
export const usersApi = {
  getMe: () => apiFetch<UserProfile>('/users/me'),
  getProfile: () => apiFetch<UserProfile>('/users/profile'),
  updateProfile: (data: Partial<UserProfile>) =>
    apiFetch<UserProfile>('/users/profile', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  getDashboard: fetchDashboard,
  getStatistics: () => apiFetch<Statistics>('/users/statistics'),
  getPreferences: () => apiFetch<Record<string, any>>('/users/preferences'),
  updatePreferences: (data: Record<string, any>) =>
    apiFetch<Record<string, any>>('/users/preferences', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
};

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------
export const paymentsApi = {
  checkoutConfig: () => apiFetch<{enabled:boolean;mode:string;reason:string;plans:Array<{id:string;slug?:string;name:string;amount:number;currency:string;billingPeriod:'DAY'|'MONTH'}>}>('/payments/checkout-config', { cache: 'no-store' }),
  createSession: (dto: { planId: string; provider: string; billingPeriod?:'DAY'|'MONTH'; couponCode?: string; successUrl: string; cancelUrl: string; }) =>
    apiFetch<any>('/payments/create-session', {
      method: 'POST',
      body: JSON.stringify(dto),
    }),
  verifyRazorpay: (payload: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string; }) =>
    apiFetch<any>('/razorpay/verify-payment', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getHistory: () => apiFetch<any>('/payments/history', { cache: 'no-store' }),
  getDiagnostics: () => apiFetch<any>('/payments/diagnostics', { cache: 'no-store' }),
};

// ---------------------------------------------------------------------------
// Plans (with fast in-memory caching & deduplicated requests)
// ---------------------------------------------------------------------------
let cachedPlansPromise: Promise<any[]> | null = null;
let cachedPlansData: any[] | null = null;
let lastPlansFetchTime = 0;
const PLANS_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

export const plansApi = {
  getPublic: async (forceRefresh = false): Promise<any[]> => {
    const now = Date.now();
    if (!forceRefresh && cachedPlansData && (now - lastPlansFetchTime < PLANS_CACHE_TTL)) {
      return cachedPlansData;
    }
    if (!forceRefresh && cachedPlansPromise) {
      return cachedPlansPromise;
    }

    cachedPlansPromise = (async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3500);
        const data = await apiFetch<any[]>('/plans/public', { signal: controller.signal });
        clearTimeout(timeoutId);
        if (Array.isArray(data) && data.length > 0) {
          cachedPlansData = data;
          lastPlansFetchTime = Date.now();
        }
        return data;
      } catch (err) {
        if (cachedPlansData) return cachedPlansData;
        throw err;
      } finally {
        cachedPlansPromise = null;
      }
    })();

    return cachedPlansPromise;
  },
  getById: (id: string) => apiFetch<any>(`/plans/${id}`),
};

// ---------------------------------------------------------------------------
// Resume
// ---------------------------------------------------------------------------

export interface Resume {
  id: string;
  userId: string;
  fileName: string;
  storagePath: string;
  publicUrl: string | null;
  fileSize: number;
  mimeType: string;
  version: number;
  isDefault: boolean;
  status: string;
  createdAt: string;
  updatedAt?: string;
}

export const resumeApi = {
  getAll: () => apiFetch<Resume[]>('/resume'),

  upload: (file: File) => {
    const form = new FormData();
    form.append('resume', file);
    return apiFormData<Resume>('/resume/upload', form);
  },

  setDefault: (id: string) =>
    apiFetch<Resume>(`/resume/${id}/default`, {
      method: 'PATCH',
      body: JSON.stringify({ isDefault: true }),
    }),

  delete: (id: string) =>
    apiFetch<{ message: string }>(`/resume/${id}`, { method: 'DELETE' }),

  async download(resume: Resume): Promise<void> {
    const stored = getStoredSession();
    const response = await fetch(apiUrl(`/resume/${resume.id}/download`), {
      headers: stored?.token ? { Authorization: `Bearer ${stored.token}` } : {},
    });
    if (!response.ok) throw new Error('Could not download this resume.');
    const url = URL.createObjectURL(await response.blob());
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = resume.fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  },
};

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

export interface Application {
  id: string;
  userId: string;
  status: string;
  appliedAt: string | null;
  createdAt: string;
  updatedAt?: string;
  jobId?: string;
  job?: {
    id: string;
    title: string;
    companyName?: string;
    company?: { name: string };
    location?: string;
    salary?: string;
  };
}

export interface ApplicationsPage {
  items: Application[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export const applicationsApi = {
  getAll: (params?: { page?: number; limit?: number; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.status) qs.set('status', params.status);
    return apiFetch<ApplicationsPage>(`/applications?${qs}`);
  },
};

// ---------------------------------------------------------------------------
// ATS Checker (via backend AI / ATS module)
// ---------------------------------------------------------------------------

export interface AtsAnalysisResult {
  overallScore: number;
  categories: {
    formatting: { score: number; status: string; items: string[] };
    keywords: { score: number; status: string; items: string[] };
    contact: { score: number; status: string; items: string[] };
    impact: { score: number; status: string; items: string[] };
  };
  jdMatchScore?: number;
}

export const atsApi = {
  analyze: (resumeId: string, jdText?: string, jobId?:string) =>
    apiFetch<AtsAnalysisResult>('/ats/analyze', {
      method: 'POST',
      body: JSON.stringify({ resumeId, ...(jobId?{jobId}:{jdText}) }),
    }),
};

// ---------------------------------------------------------------------------
// AI Features
// ---------------------------------------------------------------------------

export const aiApi = {
  generateBio: (resumeText: string) =>
    apiFetch<{ content: string; message: string }>('/ai/bio/generate', {
      method: 'POST',
      body: JSON.stringify({ resumeText }),
    }),
};

// ---------------------------------------------------------------------------
// Auth (password change)
// ---------------------------------------------------------------------------

export const authApi = {
  changePassword: (currentPassword: string, newPassword: string) =>
    apiFetch<{ message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
};

export interface AgentSettings { enabled:boolean; consent:boolean; roles:string[]; skills:string[]; locations:string[]; employmentTypes:string[]; remoteModes:string[]; dailyLimit:number }
export interface AgentPipeline {status:string;startedAt:string|null;finishedAt:string|null;stages?:Array<{name:string;at:string}>;considered?:number;matched?:number;prepared?:number;attention?:number;message?:string;matchDecisions?:Array<{jobId:string;state:string;reason:string;score:number|null}>}
export interface AgentTask { draft?:{summary:string;validation:string;preparedAt:string;coverLetter?:string|null;resumeEvidence?:{status:string;skills:string[];education:string[];experience:string[]}|null}; method?:"AGENT"|"MANUAL"; manualStatus?:ManualApplicationStatus; appliedAt?:string; notes?:string; nextAction?:string; key:string; title:string; company:string; location:string; state:string; applicationUrl:string; score:number|null; reason:string; sourceName:string; matched:string[]; missing:string[]; eligibilityReview?:string[]; eligibilityDimensions?:Array<{name:string;passed:boolean;weight:number}>; apiAvailable:boolean; receipt?:string; profileSource?:string; grounding?:{method:string;rankScore:number;summary:string;sources:Array<{id:string;source:string;text:string;score:number;url?:string}>} }
export interface FormAssistPayload {version:1;jobUrl:string;provider:string;profile:{firstName:string;lastName:string;fullName:string;email:string;phone:string};resume:{fileName:string};expiresAt:string}
export interface FormAssistResult {payload:FormAssistPayload;schema:{status:string;knownFields:string[];requiresReview:string[]};state:"HANDOFF_REQUIRED"}
export interface AgentScheduler {lastRunAt:string|null;manualAvailableAt:string|null;retryNotBefore:string|null;consecutiveFailures:number;runAttempts:number;recoveredRuns:number;leaseExpiresAt:string|null;processConcurrencyLimit:number}
export interface AgentAdminScheduler {pipelineStates:Record<string,number>;due:number;retryScheduled:number;processActive:number;processConcurrencyLimit:number;globalWorker?:{active:boolean;currentUserId:string|null;leaseExpiresAt:string|null;lastStartedAt:string|null;lastFinishedAt:string|null}}
export interface AgentPlanLimits {dailyMatches:number;monthlyApplications:number}
export interface AgentEntitlement { allowed:boolean; reason:string;planSlug?:string;billingPeriod?:'DAY'|'MONTH';subscriptionId?:string;startsAt?:string;expiresAt?:string;limits?:AgentPlanLimits }
export interface AgentWorkflowConfig {paused:boolean;dryRun:boolean;timezone:string;dailySubmitLimit:number;minimumMatchScore?:number;runIntervalMinutes?:number;liveAllowed?:boolean}
export interface AgentUsage {dailyAttempted:number;monthlyAttempted:number;dailyVerified:number;monthlyVerified:number;dailyReserved:number;monthlyReserved:number;dailyLimit:number;monthlyLimit:number}
export interface AgentRunRecord extends AgentPipeline {id:string}
export interface CompanyIdentityMapping {aliasCompanyId:string;canonicalCompanyId:string;aliasName:string;canonicalName:string;createdAt:string;reason:string}
export interface CompanyIdentityRegistry {sealed:boolean;revision:number;mappings:CompanyIdentityMapping[]}
export interface AgentAdminAccount {userId:string;paused:boolean;enabled:boolean;consent:boolean;lastRunAt:string|null;nextRunAt:string|null;status:string;verified:number;uncertain:number;pending:number}
export interface AgentApplicationReportRow {applicationId:string;userId:string;company:string|null;companyId:string|null;position:string|null;jobId:string|null;jobUrl:string|null;location:string|null;employmentType:string|null;matchScore:number|null;applicationMethod:string;status:string;appliedAt:string|null;verificationReference:string|null;resumeVersion:string|number|null;recruiterStatus:string|null;recruiterStatusSource:string|null;lastUpdatedAt:string|null;history:Array<{status:string;at:string;evidence:string}>}
export interface AgentAccountReport {userId:string;generatedAt:string;entitlement:AgentEntitlement;usage:AgentUsage;lastRunAt:string|null;nextRunAt:string|null;applications:AgentApplicationReportRow[];runs:AgentRunRecord[]}
export interface AgentWorkflow extends AgentWorkflowConfig {userPaused?:boolean;usage?:AgentUsage|null;runHistory?:AgentRunRecord[]}
export interface AgentState { lastDayPass?:{startsAt:string;expiresAt:string;status:string;prepared:number;attempted:number;verified:number;reserved:number}|null; backgroundAuthorization?:{enabled:boolean;firstName:string;lastName:string;noticeVersion:string;authorizedAt:string|null;serverEnabled:boolean};workflow?:AgentWorkflow; entitlement?:AgentEntitlement; scheduler?:AgentScheduler;runDisposition?:'PROCESS_BUSY'|'NOT_DUE_OR_COOLDOWN'|'DRY_RUN'|'ENTITLEMENT_REQUIRED'|'GLOBAL_PAUSE'|'USER_PAUSE'|'QUOTA_REACHED';pipeline?:AgentPipeline; settings:AgentSettings; tasks:AgentTask[]; todayPrepared:number; submissionMode:string; nextRunAt:string|null }
export const agentApi = {
  get:()=>apiFetch<AgentState>('/agent'),
  save:(settings:AgentSettings)=>apiFetch<AgentState>('/agent/settings',{method:'POST',body:JSON.stringify(settings)}),
  backgroundConsent:(body:{enabled:boolean;firstName?:string;lastName?:string;noticeVersion?:string;confirmed?:boolean})=>apiFetch<AgentState>('/agent/background-consent',{method:'POST',body:JSON.stringify(body)}),
  run:()=>apiFetch<AgentState>('/agent/run',{method:'POST'}),
  formAssist:(key:string,details:{consent:true;firstName:string;lastName:string})=>apiFetch<FormAssistResult>(`/agent/tasks/${encodeURIComponent(key)}/form-assist`,{method:'POST',body:JSON.stringify(details)}),
  task:(key:string,action:string,receipt?:string)=>apiFetch<AgentState>(`/agent/tasks/${encodeURIComponent(key)}`,{method:'POST',body:JSON.stringify({action,receipt})}),
  submit:(key:string,details:{firstName:string;lastName:string;consent:boolean;liveConfirmed?:boolean})=>apiFetch<AgentState>(`/agent/tasks/${encodeURIComponent(key)}/submit`,{method:'POST',body:JSON.stringify(details)}),
  overview:()=>apiFetch<{enabled:number;states:Record<string,number>;scheduler?:AgentAdminScheduler;workflow?:AgentWorkflowConfig}>('/agent/admin/overview'),
  companyIdentities:()=>apiFetch<CompanyIdentityRegistry>('/agent/admin/company-identities'),
  registerCompanyAlias:(aliasCompanyId:string,canonicalCompanyId:string,reason:string)=>apiFetch<{ok:boolean;sealed:boolean;mapping:CompanyIdentityMapping}>('/agent/admin/company-identities/aliases',{method:'POST',body:JSON.stringify({aliasCompanyId,canonicalCompanyId,reason,confirmed:true})}),
  report:()=>apiFetch<AgentAccountReport>('/agent/report'),
  verifyEligibility:(jobId:string,body:{confirmed:true;evidence:string;criteria:Record<string,unknown>})=>apiFetch<{jobId:string;recorded:boolean;backgroundCompleteness:boolean}>(`/agent/admin/jobs/${encodeURIComponent(jobId)}/eligibility`,{method:'POST',body:JSON.stringify(body)}),
  adminReport:(userId:string)=>apiFetch<AgentAccountReport>(`/agent/admin/accounts/${encodeURIComponent(userId)}/report`),
  adminReconcile:(userId:string)=>apiFetch<AgentAccountReport>(`/agent/admin/accounts/${encodeURIComponent(userId)}/reconcile`,{method:'POST'}),
  adminAccounts:()=>apiFetch<AgentAdminAccount[]>('/agent/admin/accounts'),
  adminPause:(userId:string,paused:boolean)=>apiFetch<{userId:string;paused:boolean}>(`/agent/admin/accounts/${encodeURIComponent(userId)}/pause`,{method:'POST',body:JSON.stringify({paused})}),
  adminRun:(userId:string)=>apiFetch<AgentState>(`/agent/admin/accounts/${encodeURIComponent(userId)}/run`,{method:'POST'}),
  configureWorkflow:(config:{paused:boolean;dryRun:boolean;minimumMatchScore?:number;runIntervalMinutes?:number})=>apiFetch<AgentWorkflowConfig>('/agent/admin/config',{method:'POST',body:JSON.stringify(config)}),
  manual:(entry:ManualApplicationEntry)=>apiFetch<AgentState>('/agent/manual',{method:'POST',body:JSON.stringify(entry)}),
  manualUpdate:(key:string,details:{status:ManualApplicationStatus;notes?:string;confirmed:true})=>apiFetch<AgentState>(`/agent/manual/${encodeURIComponent(key)}`,{method:'POST',body:JSON.stringify(details)}),
};
export interface ImportSource {id:string;provider:string;boardUrl:string;isActive:boolean;company:{name:string};logs:Array<{status:string;jobsAdded:number;jobsUpdated:number;errorMessage?:string}>}
export const agentAdminApi={
  sources:()=>apiFetch<ImportSource[]>('/job-imports'),
  companies:()=>apiFetch<{items:Array<{id:string;name:string}>}>('/companies?limit=100'),
  create:(source:{companyId:string;provider:string;boardUrl:string})=>apiFetch<ImportSource>('/job-imports',{method:'POST',body:JSON.stringify(source)}),
  run:(sourceId:string)=>apiFetch<{status:string;jobsAdded:number;jobsUpdated:number;jobsChanged?:number;jobsUnchanged?:number;jobsClosed?:number;nextRunAt?:string|null;errorMessage?:string}>(`/job-imports/${encodeURIComponent(sourceId)}/trigger`,{method:'POST'}),
};
export interface PrivateArchiveState {configured:boolean;enabled:boolean;status:string;syncedAt:string|null;expiresAt:string|null;retentionDays:number;current:boolean;applicationLog?:{configured:boolean;enabled:boolean;status:string;syncedAt:string|null};profile:{profile:Record<string,unknown>;matching:Record<string,unknown>;resume:null|{fileName:string;size:number;mimeType:string}}|null}
export interface PrivateArchiveList {configured:boolean;records:Array<{recordKey:string;status:string;syncedAt:string|null;expiresAt:string|null}>}
export const archiveApi={
  own:()=>apiFetch<PrivateArchiveState>('/archive'),
  consent:()=>apiFetch<PrivateArchiveState>('/archive/consent',{method:'POST',body:JSON.stringify({consent:true})}),
  sync:()=>apiFetch<PrivateArchiveState>('/archive/sync',{method:'POST'}),
  logConsent:(consent:boolean)=>apiFetch<PrivateArchiveState>('/archive/application-log-consent',{method:'POST',body:JSON.stringify({consent})}),
  revoke:()=>apiFetch<PrivateArchiveState>('/archive/revoke',{method:'POST',body:JSON.stringify({confirmDelete:true})}),
  adminList:()=>apiFetch<PrivateArchiveList>('/archive/admin'),
  adminRead:(key:string)=>apiFetch<{data:NonNullable<PrivateArchiveState['profile']>;resumePrivateLink:string|null;syncedAt:string}>(`/archive/admin/${encodeURIComponent(key)}`),
  async adminDownload(key:string,filename:string){const token=getStoredSession()?.token;const res=await fetch(apiUrl(`/archive/admin/${encodeURIComponent(key)}/resume`),{headers:token?{Authorization:`Bearer ${token}`}:{}});if(!res.ok)throw new Error('Private archive resume unavailable or access denied.');const url=URL.createObjectURL(await res.blob());const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},
};

export interface LiveJob {id:string; title:string; location:string|null; remoteMode:string; employmentType:string; sourceName:string; applyUrl:string|null; description:string|null; updatedAt:string; lastSeenAt?:string|null; company:{name:string;industry?:string|null}}
export interface LiveJobDetail extends LiveJob {descriptionAvailable:boolean;descriptionTruncated:boolean;sourceRefreshedAt:string}
export interface LiveJobFilters {company?:string;domain?:string;mode?:string}
export interface LiveJobFreshness {sourceCount:number;freshCount:number;staleCount:number;failedCount:number;lastSuccessAt:string|null;nextRefreshAt:string|null}
export const liveJobsApi={detail:(id:string)=>apiFetch<LiveJobDetail>(`/search/live/${encodeURIComponent(id)}`),search:(q:string,location:string,type:string,page:number,filters:LiveJobFilters={})=>apiFetch<{items:LiveJob[];page:number;total:number;limit:number;freshness?:LiveJobFreshness}>(`/search/live?${new URLSearchParams({q,location,type,page:String(page),company:filters.company||"",domain:filters.domain||"",mode:filters.mode||""})}`)};

export type SavedJobStatus = 'OPEN' | 'CLOSED' | 'STALE' | 'NO_LONGER_AVAILABLE';
export interface SavedJob {jobId:string;title:string;company:string;location:string|null;remoteMode:string;employmentType:string;sourceName:string;status:SavedJobStatus;applyUrl:string|null;lastSeenAt:string|null;lastSourceRefresh:string|null;savedAt:string;notes:string;followUpDate:string|null;due:boolean}
export const savedJobsApi = {
  contains:(jobIds:string[])=>apiFetch<{jobIds:string[]}>('/saved-jobs/contains',{method:'POST',body:JSON.stringify({jobIds})}),
  list:(page=1)=>apiFetch<{items:SavedJob[];page:number;limit:number;total:number}>(`/saved-jobs?page=${page}`),
  save:(jobId:string)=>apiFetch<{saved:boolean}>(`/saved-jobs/${encodeURIComponent(jobId)}`,{method:'POST'}),
  remove:(jobId:string)=>apiFetch<{saved:boolean}>(`/saved-jobs/${encodeURIComponent(jobId)}`,{method:'DELETE'}),
  edit:(jobId:string,edit:{notes?:string;followUpDate?:string|null})=>apiFetch<{updated:boolean}>(`/saved-jobs/${encodeURIComponent(jobId)}`,{method:'PATCH',body:JSON.stringify(edit)}),
};

export interface OperationalSheetsConsent {configured:boolean;enabled:boolean;updatedAt:string|null;noticeVersion:string;notice:string}
export interface OperationalSheetsStatus {configured:boolean;status:string;generation:number;syncedGeneration:number|null;attempts:number;consecutiveFailures:number;nextAt:string|null;lastSuccessAt:string|null;lastAttemptAt:string|null;rowCount:number;lastError:string|null}
export const operationalSheetsApi={
 consent:()=>apiFetch<OperationalSheetsConsent>('/operational-sheets/consent'),
 setConsent:(enabled:boolean,noticeVersion:string)=>apiFetch<OperationalSheetsConsent>('/operational-sheets/consent',{method:'POST',body:JSON.stringify({enabled,noticeVersion})}),
 status:()=>apiFetch<OperationalSheetsStatus>('/operational-sheets/admin/status'),
 retry:()=>apiFetch<{status:string}>('/operational-sheets/admin/retry',{method:'POST'}),
};
