'use strict';
const { createPublicKey, verify } = require('node:crypto');
const GOOGLE_JWKS = 'https://www.googleapis.com/oauth2/v3/certs';
const CLIENT_PATTERN = /^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;
const isConfiguredClientId = (value) => typeof value === 'string' && CLIENT_PATTERN.test(value);
let cache = { keys: [], expiresAt: 0, loadedAt: 0 };
let refresh;
async function googleKeys(force = false) {
  const now = Date.now();
  if (cache.expiresAt > now && (!force || now-cache.loadedAt<30000)) return cache.keys;
  if (!refresh) refresh = (async () => {
    const response = await fetch(GOOGLE_JWKS, { signal: AbortSignal.timeout(7000), redirect: 'error' });
    if (!response.ok) throw new Error('Google public keys unavailable');
    const body = await response.json();
    if (!Array.isArray(body.keys) || body.keys.length < 1 || body.keys.length > 32) throw new Error('Invalid Google key set');
    const maxAge = Number(/max-age=(\d+)/i.exec(response.headers.get('cache-control') || '')?.[1] || 300);
    const loadedAt = Date.now();
    cache = { keys: body.keys, loadedAt, expiresAt: loadedAt + Math.min(86400, Math.max(60, maxAge))*1000 };
    return cache.keys;
  })().finally(() => { refresh = undefined; });
  return refresh;
}
function decodePart(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Malformed token');
  return JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
}
function validateClaims(payload, clientId, now = Math.floor(Date.now()/1000)) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid token claims');
  const { aud, azp, iss, sub, email, email_verified, exp, iat, nbf, hd } = payload;
  if (!isConfiguredClientId(clientId) || aud !== clientId || (azp !== undefined && azp !== clientId) ||
      !['accounts.google.com','https://accounts.google.com'].includes(iss) ||
      typeof sub !== 'string' || !sub.trim() || sub.length > 255 ||
      typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email_verified !== true || !Number.isSafeInteger(exp) || exp <= now ||
      !Number.isSafeInteger(iat) || iat > now + 60 || iat > exp ||
      (nbf !== undefined && (!Number.isSafeInteger(nbf) || nbf > now))) {
    throw new Error('Invalid Google ID token claims');
  }
  const normalizedEmail = email.trim().toLowerCase();
  const authoritativeEmail = normalizedEmail.endsWith('@gmail.com') ||
    (typeof hd === 'string' && hd.toLowerCase() === normalizedEmail.split('@')[1]);
  return { sub, email: normalizedEmail, name: typeof payload.name === 'string' ? payload.name.slice(0, 200) : '',
    givenName: typeof payload.given_name === 'string' ? payload.given_name.slice(0, 200) : '', authoritativeEmail };
}
async function verifyGoogleIdToken(token, clientId, { getKeys = googleKeys, now = Math.floor(Date.now()/1000) } = {}) {
  if (!isConfiguredClientId(clientId)) throw new Error('Google sign-in is not configured');
  if (typeof token !== 'string' || token.length > 16384) throw new Error('Invalid token');
  const parts = token.split('.');
  if (parts.length !== 3 || !parts.every(p => /^[A-Za-z0-9_-]+$/.test(p))) throw new Error('Malformed token');
  const header = decodePart(parts[0]);
  const payload = decodePart(parts[1]);
  // Reject attacker-controlled key sources and algorithms. No token is sent to Google; only public keys are fetched.
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(header.kid) ||
      header.jku || header.jwk || header.x5u || header.crit) throw new Error('Invalid signing header');
  const claims = validateClaims(payload, clientId, now);
  let keys = await getKeys();
  let key = keys.find(k => k.kid === header.kid);
  if (!key) { keys = await getKeys(true); key = keys.find(k => k.kid === header.kid); }
  if (!key || key.kty !== 'RSA' || (key.alg && key.alg !== 'RS256') || (key.use && key.use !== 'sig')) throw new Error('Unknown signing key');
  const publicKey = createPublicKey({ key, format: 'jwk' });
  if (publicKey.asymmetricKeyType !== 'rsa' || (publicKey.asymmetricKeyDetails?.modulusLength || 0)<2048 ||
      !verify('RSA-SHA256', Buffer.from(parts[0]+'.'+parts[1]), publicKey, Buffer.from(parts[2], 'base64url'))) throw new Error('Invalid Google signature');
  return claims;
}
module.exports = { verifyGoogleIdToken, validateClaims, isConfiguredClientId };
