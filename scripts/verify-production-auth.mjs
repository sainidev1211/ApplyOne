// Read-only production smoke test; performs no sign-in, takes no tokens, prints no IDs.
import { parseGoogleConfig } from '../src/config/googleAuth.ts';

const apiOrigin = process.argv[2];
if (!apiOrigin) throw new Error('Usage: node scripts/verify-production-auth.mjs <verified HTTPS backend origin> [frontend origin]');
const frontOrigin = process.argv[3] || 'https://www.applyone.co.in';
const APPROVED_RENDER_HOST = 'applyone-backend.onrender.com';
function validateOrigin(value) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || value.includes('\\')) {
    throw new Error('Supply an HTTPS origin without credentials or path.');
  }
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.username || url.password || url.search || url.hash || url.port) {
    throw new Error('Supply an HTTPS origin without credentials or path.');
  }
  return url.origin;
}
const api = validateOrigin(apiOrigin);
const apiHost = new URL(api).hostname.toLowerCase();
if (['localhost','127.0.0.1','[::1]','onrender.com'].includes(apiHost) || (apiHost.endsWith('.onrender.com') && apiHost !== APPROVED_RENDER_HOST)) {
  throw new Error('Supply the verified ApplyOne backend origin, not localhost or an unapproved Render endpoint.');
}
const front = validateOrigin(frontOrigin);
let failures = 0;
async function check(name, path, verify) {
  try {
    const response = await fetch(api + path, { signal: AbortSignal.timeout(30000), redirect:'error', headers:{Origin:front} });
    if (!response.ok) throw new Error('HTTP '+response.status);
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Non-JSON response');
    const body=await response.json();
    verify(body?.data ?? body, response.headers);
    console.log('PASS '+name);
  } catch (err) {
    failures++;
    const safe = err instanceof Error && /^(HTTP \d+|Non-JSON response|Not ready|Google sign-in is disabled|Invalid Google configuration response\.|Origin not allowed|Missing no-store)$/.test(err.message)
      ? err.message : 'Request failed or response invalid';
    console.error('BLOCKED '+name+': '+safe);
  }
}
await check('Backend DB readiness','/health/ready',(data)=>{
  if (data?.status!=='ready' || data?.mongodb!==true || data?.postgresql!==true) throw new Error('Not ready');
});
await check('Google config and CORS','/api/v1/auth/google/config',(data, headers)=>{
  const config=parseGoogleConfig(data);
  if (!config.enabled) throw new Error('Google sign-in is disabled');
  if (headers.get('access-control-allow-origin') !== front) throw new Error('Origin not allowed');
  if (!String(headers.get('cache-control')).includes('no-store')) throw new Error('Missing no-store');
});
if (failures) process.exitCode=1;
