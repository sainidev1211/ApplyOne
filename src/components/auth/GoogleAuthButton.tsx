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
  const [clientId, setClientId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const signInWithGoogle = useAuthStore(state => state.signInWithGoogle);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const abort = new AbortController();
    const check = async () => {
      try {
        const config = await authClient.googleConfig(abort.signal);
        if (abort.signal.aborted) return;
        if (!config.enabled || !config.clientId || !/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(config.clientId)) {
          setStatus('disabled');
          return;
        }
        // If a public build ID was explicitly specified, require it to match backend configuration.
        const buildId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
        if (buildId && buildId !== config.clientId) {
          setStatus('error');
          return;
        }
        await loadGoogleScript();
        if (!abort.signal.aborted) {
          setClientId(config.clientId);
          setStatus('ready');
        }
      } catch {
        if (!abort.signal.aborted) setStatus('error');
      }
    };
    void check();
    return () => abort.abort();
  }, []);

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
      setStatus('error');
    }
    return () => target.replaceChildren();
  }, [status, clientId, onCredential, buttonText]);

  if (status !== 'ready') return (
    <div className={`w-full space-y-1 ${className}`}>
      <button type="button" disabled className="w-full rounded-xl border border-border-light dark:border-border-dark py-2.5 text-sm opacity-60">
        {status === 'checking' ? 'Checking Google sign-in…' : buttonText}
      </button>
      <p role="status" className="text-xs text-center text-text-secondary-light dark:text-text-secondary-dark">
        {status === 'checking' ? 'Email and password sign-in is available.' :
          status === 'disabled' ? 'Google sign-in is not configured. Continue with email and password.' :
          'Google sign-in is currently unavailable. Continue with email and password.'}
      </p>
    </div>
  );

  return (
    <div className={`w-full ${className}`} aria-busy={loading}>
      <div ref={container} className={`flex justify-center ${disabled || loading ? 'pointer-events-none opacity-60' : ''}`} />
      {loading && <p className="text-xs text-center" role="status">Signing in securely…</p>}
    </div>
  );
}
