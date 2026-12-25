'use strict';

// System VERCEL marker is normally present. The explicit flag also covers
// deployments with automatically exposed Vercel system variables disabled.
function isServerlessRuntime(env = process.env) {
  return env.VERCEL === '1' || env.APPLYONE_SERVERLESS === 'true';
}

function isHttpsOrigin(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value &&
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch { return false; }
}

function serverlessConfigurationIssues(env = process.env) {
  if (!isServerlessRuntime(env)) return [];
  const issues = [];
  if (env.LOCAL_ONLY === 'true') issues.push('LOCAL_ONLY must not be true');
  if (typeof env.MONGODB_URI !== 'string' || !/^mongodb(?:\+srv)?:\/\/.+/.test(env.MONGODB_URI)) issues.push('MONGODB_URI');
  if (typeof env.DATABASE_URL !== 'string' || !/^postgres(?:ql)?:\/\/.+/.test(env.DATABASE_URL)) issues.push('DATABASE_URL');
  if (typeof env.JWT_SECRET !== 'string' || env.JWT_SECRET.length < 32) issues.push('JWT_SECRET (minimum length 32)');
  const origins = String(env.FRONTEND_URL || '').split(',').map(x => x.trim());
  if (!origins.length || !origins.every(isHttpsOrigin)) issues.push('FRONTEND_URL (exact HTTPS origins)');
  return issues;
}

function scheduleOptions(env = process.env) {
  if (!isServerlessRuntime(env)) return {};
  // A Vercel function is not a long-lived scheduler. Even admin or auth
  // requests must not implicitly start unattended jobs or reconciliation.
  return { cronJobs: false, intervals: false, timeouts: false };
}

function mongoPoolOptions(env = process.env) {
  return isServerlessRuntime(env) ? { maxPoolSize: 5, minPoolSize: 0, serverSelectionTimeoutMS: 10000 } : {};
}

function postgresPoolOptions() {
  return { max: 2, connectionTimeoutMillis: 10000, idleTimeoutMillis: 15000, allowExitOnIdle: true };
}

function uploadSizeLimitMb(env = process.env) {
  const requested = Number.parseInt(env.MAX_UPLOAD_SIZE_MB || '10', 10);
  const safe = Number.isInteger(requested) && requested > 0 ? requested : 10;
  return isServerlessRuntime(env) ? Math.min(safe, 4) : safe;
}

module.exports = { isServerlessRuntime, isHttpsOrigin, serverlessConfigurationIssues,
  scheduleOptions, mongoPoolOptions, postgresPoolOptions, uploadSizeLimitMb };
