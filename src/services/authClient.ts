import { AuthSession } from '@/types/auth';
import { ServiceResponse } from '@/types/services';

import { apiUrl } from '@/config/apiEndpoint';
import { parseGoogleConfig } from '@/config/googleAuth';

const SESSION_KEY = 'applyone_app_session';

export interface StoredUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  accountType: string;
  phone?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
}

export interface StoredSession {
  token: string;
  user: StoredUser;
}

export function getStoredSession(): StoredSession | null {
  try {
    const value = localStorage.getItem(SESSION_KEY);
    return value ? (JSON.parse(value) as StoredSession) : null;
  } catch {
    return null;
  }
}

export function clearStoredSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

function saveSession(token: string, user: StoredUser): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ token, user }));
}

// All sign-in methods persist only the backend-issued session, not Google credentials.

export function updateStoredUser(values: Partial<StoredUser>): void {
  const session = getStoredSession();
  if (session) saveSession(session.token, { ...session.user, ...values });
}

function toAuthSession(payload: any): AuthSession {
  if (typeof payload?.accessToken !== 'string' || !payload.accessToken ||
      typeof payload?.user?.id !== 'string' || typeof payload.user.email !== 'string') {
    throw new Error('The authentication server returned an invalid session.');
  }
  const user = payload.user as StoredUser;
  saveSession(payload.accessToken, user);
  return {
    user: {
      id: user.id,
      email: user.email,
    },
    session: {
      access_token: payload.accessToken,
      token_type: payload.tokenType ?? 'Bearer',
      expires_in: payload.expiresIn ?? 604800,
    },
  };
}

async function request(path: string, init: RequestInit): Promise<any> {
  const response = await fetch(apiUrl(path), { ...init, credentials: 'omit', cache: 'no-store', redirect: 'error' });
  let body: any;
  try {
    if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) throw new Error('Non-JSON response');
    body = await response.json();
  } catch {
    throw new Error('The authentication API returned an unexpected response. Please try again later.');
  }
  if (!response.ok) {
    if (response.status === 404 && path === '/auth/google/config') {
      throw new Error('Google sign-in is not available on the current backend release.');
    }
    throw new Error(typeof body?.message === 'string' ? body.message : `Request failed (${response.status})`);
  }
  return body?.data ?? body;
}

export const authClient = {
  async signOut(token?:string):Promise<boolean>{
    if(!token)return true;
    try{await request('/auth/logout',{method:'POST',headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(5000)});return true;}catch{return false;}
  },
  async signIn(email: string, password: string, adminOnly = false): Promise<ServiceResponse<AuthSession & { needsProfileCompletion?: boolean }>> {
    try {
      const payload = await request(adminOnly ? '/auth/admin/login' : '/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const session = toAuthSession(payload);
      return {
        success: true,
        data: { ...session, needsProfileCompletion: payload.needsProfileCompletion },
        error: null,
        message: 'Signed in successfully.',
      };
    } catch (error: any) {
      return { success: false, data: null, error: error.message, message: error.message };
    }
  },

  async signUp(formData: FormData): Promise<ServiceResponse<AuthSession & { needsProfileCompletion?: boolean }>> {
    try {
      const payload = await request('/auth/signup', { method: 'POST', body: formData });
      const session = toAuthSession(payload);
      return {
        success: true,
        data: { ...session, needsProfileCompletion: payload.needsProfileCompletion },
        error: null,
        message: 'Account created successfully.',
      };
    } catch (error: any) {
      return { success: false, data: null, error: error.message, message: error.message };
    }
  },

  async googleConfig(signal?: AbortSignal): Promise<{ enabled: boolean; clientId: string | null }> {
    return parseGoogleConfig(await request('/auth/google/config', { method: 'GET', signal }));
  },

  async googleAuth(credential: string): Promise<ServiceResponse<AuthSession & { needsProfileCompletion?: boolean }>> {
    try {
      const payload = await request('/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential }),
      });
      const session = toAuthSession(payload);
      return {
        success: true,
        data: { ...session, needsProfileCompletion: payload.needsProfileCompletion },
        error: null,
        message: 'Authenticated with Google.',
      };
    } catch (error: any) {
      return { success: false, data: null, error: error.message, message: error.message };
    }
  },

  async completeProfile(formData: FormData): Promise<ServiceResponse<AuthSession>> {
    try {
      const stored = getStoredSession();
      const payload = await request('/auth/complete-profile', {
        method: 'POST',
        headers: stored?.token ? { Authorization: `Bearer ${stored.token}` } : undefined,
        body: formData,
      });
      return { success: true, data: toAuthSession(payload), error: null, message: 'Profile completed.' };
    } catch (error: any) {
      return { success: false, data: null, error: error.message, message: error.message };
    }
  },

  async forgotPassword(email: string): Promise<ServiceResponse<{ isGoogleOnly?: boolean }>> {
    try {
      const payload = await request('/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      return {
        success: true,
        data: payload,
        error: null,
        message: payload.message || 'Recovery email sent if account exists.',
      };
    } catch (error: any) {
      return { success: false, data: null, error: error.message, message: error.message };
    }
  },

  async resetPassword(token: string, newPassword: string): Promise<ServiceResponse<any>> {
    try {
      const payload = await request('/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }),
      });
      return {
        success: true,
        data: payload,
        error: null,
        message: payload.message || 'Password reset successfully.',
      };
    } catch (error: any) {
      return { success: false, data: null, error: error.message, message: error.message };
    }
  },

  async getCurrentUser(): Promise<ServiceResponse<StoredUser>> {
    const stored = getStoredSession();
    if (!stored) return { success: false, data: null, error: 'No active session.', message: 'No active session.' };
    try {
      const user = await request('/auth/me', { headers: { Authorization: `Bearer ${stored.token}` } });
      return { success: true, data: user, error: null, message: 'Session restored.' };
    } catch (error: any) {
      clearStoredSession();
      return { success: false, data: null, error: error.message, message: error.message };
    }
  },
};
