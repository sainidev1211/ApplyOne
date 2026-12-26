// Production builds must explicitly set VITE_API_URL to the verified HTTPS
// backend origin (never an arbitrary Render host, guessed host, or localhost).
export const APPROVED_RENDER_HOST = 'applyone-backend.onrender.com';
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

function isDisallowedRenderHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === APPROVED_RENDER_HOST) return false;
  return host === 'onrender.com' || host.endsWith('.onrender.com');
}

export function resolveApiBase(configured?: string, browserOrigin?: string): string | null {
  let page: URL | undefined;
  try { if (browserOrigin) page = new URL(browserOrigin); } catch { return null; }
  const isLocal = page !== undefined && loopbackHosts.has(page.hostname);
  const raw = configured?.trim();
  if (!raw) {
    if (isLocal) return 'http://localhost:3000/api/v1';
    return null;
  }
  try {
    const backend = new URL(raw);
    if (backend.username || backend.password || backend.search || backend.hash) return null;
    if (isDisallowedRenderHost(backend.hostname)) return null;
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
