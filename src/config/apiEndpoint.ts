// A build without VITE_API_URL must never send a production user's credentials
// to their own localhost, a preview deployment, or an arbitrary fallback host.
export const PRODUCTION_API_ORIGIN = 'https://applyone-backend.onrender.com';
const productionHosts = new Set(['applyone.co.in', 'www.applyone.co.in']);
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

export function resolveApiBase(configured?: string, browserOrigin?: string): string | null {
  let page: URL | undefined;
  try { if (browserOrigin) page = new URL(browserOrigin); } catch { return null; }
  const isLocal = page !== undefined && loopbackHosts.has(page.hostname);
  const raw = configured?.trim();
  if (!raw) {
    if (isLocal) return 'http://localhost:3000/api/v1';
    if (page?.protocol === 'https:' && productionHosts.has(page.hostname))
      return `${PRODUCTION_API_ORIGIN}/api/v1`;
    return null;
  }
  try {
    const backend = new URL(raw);
    if (backend.username || backend.password || backend.search || backend.hash) return null;
    if (loopbackHosts.has(backend.hostname) && !isLocal) return null;
    if (backend.protocol !== 'https:' &&
        !(backend.protocol === 'http:' && isLocal && loopbackHosts.has(backend.hostname))) return null;
    const basePath = backend.pathname.replace(/\/+$/, '').replace(/\/api(?:\/v1)?$/i, '');
    return `${backend.origin}${basePath}/api/v1`;
  } catch { return null; }
}

const API_BASE = resolveApiBase(
  import.meta.env?.VITE_API_URL,
  typeof window === 'undefined' ? undefined : window.location.origin,
);

export function apiUrl(path: string): string {
  if (!API_BASE) throw new Error('Backend API is not configured securely for this deployment.');
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error('Invalid API path.');
  return `${API_BASE}${path}`;
}
