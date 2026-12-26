import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { toast } from '@/store/toastStore';
import { ROUTES } from '@/config/appConfig';
import { authClient } from '@/services/authClient';

interface GoogleAuthButtonProps {
  buttonText?: string;
  className?: string;
  disabled?: boolean;
}
declare global {
  interface Window {
    google?: { accounts: { id: {
      initialize(config: { client_id: string; callback: (response: {credential: string}) => void; auto_select?: boolean; ux_mode?: 'popup' }): void;
      renderButton(parent: HTMLElement, options: {type: 'standard'; theme: 'outline'; size: 'large'; text: 'signin_with' | 'signup_with' | 'continue_with'; width: number; shape: 'rectangular'}): void;
    } } };
  }
}

// Lazily load Google Identity Services only on deliberate owner configuration.
let scriptPromise: Promise<void> | undefined;
function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      const timeout = window.setTimeout(() => {
        script.remove();
        reject(new Error('Google sign-in did not load.'));
      }, 12000);
      script.onload = () => {
        window.clearTimeout(timeout);
        if (window.google?.accounts?.id) resolve();
        else { script.remove(); reject(new Error('Google sign-in unavailable.')); }
      };
      script.onerror = () => {
        window.clearTimeout(timeout);
        script.remove();
        reject(new Error('Google sign-in unavailable.'));
      };
      document.head.appendChild(script);
    }).catch((error) => { scriptPromise = undefined; throw error; });
  }
  return scriptPromise;
}

export function GoogleAuthButton({buttonText = 'Continue with Google', className = '', disabled = false}: GoogleAuthButtonProps) {
  const [status, setStatus] = useState<'checking' | 'disabled' | 'ready' | 'error'>('checking');
  const [checkAgain, setCheckAgain] = useState(0);
  const [diagnostic, setDiagnostic] = useState('Google sign-in is temporarily unavailable.');
  const [clientId, setClientId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const signInWithGoogle = useAuthStore(state => state.signInWithGoogle);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const abort = new AbortController();
    let discarded = false;
    let timedOut = false;
    setStatus('checking');
    setClientId(null);
    const timeout = window.setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, 25000);
    const check = async () => {
      try {
        const config = await authClient.googleConfig(abort.signal);
        window.clearTimeout(timeout);
        if (discarded) return;
        if (!config.enabled || !config.clientId) {
          setStatus('disabled');
          return;
        }
        // The backend supplies the authoritative public ID. An explicitly
        // configured front-end ID must agree, rather than requesting a token
        // for an audience the backend would reject.
        const buildId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
        if (buildId && buildId !== config.clientId) {
          setDiagnostic('Google sign-in configuration is out of sync. Contact support.');
          setStatus('error');
          return;
        }
        try {
          await loadGoogleScript();
        } catch {
          if (!discarded) {
            setDiagnostic('Google sign-in could not load in this browser.');
            setStatus('error');
          }
          return;
        }
        if (!discarded) {
          setClientId(config.clientId);
          setStatus('ready');
        }
      } catch (error) {
        if (!discarded) {
          setDiagnostic(timedOut ? 'The sign-in service is taking longer than expected.' :
            error instanceof Error && error.message === 'Google sign-in is not available on the current backend release.'
              ? error.message
              : 'The sign-in service is temporarily unavailable.');
          setStatus('error');
        }
      } finally {
        window.clearTimeout(timeout);
      }
    };
    void check();
    return () => {
      discarded = true;
      window.clearTimeout(timeout);
      abort.abort();
    };
  }, [checkAgain]);

  const onCredential = useCallback(async (response: {credential: string}) => {
    if (disabled || submitting.current) return;
    if (!response.credential) {
      toast.error('No Google credential was returned.', 'Sign in failed');
      return;
    }
    submitting.current = true;
    setLoading(true);
    try {
      const result = await signInWithGoogle(response.credential);
      if (!result.success) {
        toast.error(result.error || 'Google sign-in failed. Use your existing sign-in method or try again.', 'Authentication failed');
        return;
      }
      toast.success(result.message || 'Authenticated successfully.', 'Welcome');
      const requested = (location.state as {from?: {pathname?: string}} | null)?.from?.pathname;
      navigate(result.needsProfileCompletion ? ROUTES.COMPLETE_PROFILE :
        requested && /^\/dashboard(?:\/|$)/.test(requested) ? requested : ROUTES.DASHBOARD, {replace: true});
    } catch {
      toast.error('Google sign-in failed. Please try again.', 'Authentication failed');
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }, [disabled, signInWithGoogle, navigate, location.state]);

  useEffect(() => {
    if (status !== 'ready' || !clientId || !container.current || !window.google?.accounts?.id) return;
    const target = container.current;
    try {
      window.google.accounts.id.initialize({client_id: clientId, callback: onCredential, auto_select: false, ux_mode: 'popup'});
      target.replaceChildren();
      window.google.accounts.id.renderButton(target, {
        type: 'standard', theme: 'outline', size: 'large', shape: 'rectangular',
        text: /sign up/i.test(buttonText) ? 'signup_with' : /sign in/i.test(buttonText) ? 'signin_with' : 'continue_with',
        width: Math.max(200, Math.min(400, Math.floor(target.clientWidth || 320))),
      });
    } catch {
      setDiagnostic('Google sign-in could not load in this browser.');
      setStatus('error');
    }
    return () => target.replaceChildren();
  }, [status, clientId, onCredential, buttonText]);

  if (status !== 'ready') return (
    <div className={`w-full space-y-2 ${className}`}>
      <button
        type="button"
        disabled={disabled || status === 'checking'}
        onClick={() => { if (status !== 'checking') setCheckAgain(value => value + 1); }}
        className="w-full h-11 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-sm font-semibold flex items-center justify-center gap-2.5 shadow-sm transition-colors disabled:cursor-wait"
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
          <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
          <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
        </svg>
        <span>{status === 'checking' ? 'Loading Google sign-in…' : buttonText}</span>
      </button>
      {status !== 'checking' && (
        <p role="status" className="text-xs text-center text-text-secondary-light dark:text-text-secondary-dark">
          {status === 'disabled'
            ? 'Google sign-in is not configured on the backend yet. Click above to retry or continue with email.'
            : `${diagnostic} Click the Google button to retry or sign in with email.`}
        </p>
      )}
    </div>
  );

  return (
    <div className={`w-full ${className}`} aria-busy={loading}>
      <div ref={container} className={`flex justify-center ${disabled || loading ? 'pointer-events-none opacity-60' : ''}`} />
      {loading && <p className="text-xs text-center" role="status">Signing in securely…</p>}
    </div>
  );
}
