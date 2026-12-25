'use strict';
const { createHash } = require('node:crypto');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const text = (v, max = 250) =>
  typeof v === 'string' ? v.trim().slice(0, max) : null;
const list = (v, max = 40) =>
  Array.isArray(v)
    ? [
        ...new Set(
          v
            .filter((x) => typeof x === 'string')
            .map((x) => x.trim().slice(0, 100))
            .filter(Boolean),
        ),
      ].slice(0, max)
    : [];
function bufferOf(data) {
  if (Buffer.isBuffer(data)) return data;
  if (data?.buffer instanceof Uint8Array)
    return Buffer.from(
      data.buffer.subarray(
        0,
        Number.isInteger(data.position) ? data.position : data.buffer.length,
      ),
    );
  if (data instanceof Uint8Array) return Buffer.from(data);
  return null;
}
function snapshot(user, agentSettings, recordKey) {
  const resume = (user.resumes || []).find(
    (r) => r.isDefault && r.status === 'ACTIVE',
  );
  const bytes = bufferOf(resume?.fileData);
  const mime = String(resume?.mimeType || '');
  const supported = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ];
  const valid =
    bytes &&
    bytes.length > 0 &&
    bytes.length <= 10 * 1024 * 1024 &&
    supported.includes(mime);
  const data = {
    schemaVersion: 1,
    recordKey,
    profile: {
      fullName: text(user.fullName),
      email: text(user.email),
      phone: text(user.phone),
      accountType: text(user.accountType),
      country: text(user.country),
      city: text(user.city),
      bio: text(user.bio, 2000),
      linkedinUrl: text(user.linkedinUrl, 1000),
      githubUrl: text(user.githubUrl, 1000),
      portfolioUrl: text(user.portfolioUrl, 1000),
      employmentTypes: list(user.employmentTypes),
      expectedPackageInternship: text(user.expectedPackageInternship),
      expectedPackageFullTime: text(user.expectedPackageFullTime),
      expectedPackagePartTime: text(user.expectedPackagePartTime),
    },
    matching: {
      roles: list(agentSettings?.roles),
      skills: list(agentSettings?.skills),
      locations: list(agentSettings?.locations),
      employmentTypes: list(agentSettings?.employmentTypes),
      remoteModes: list(agentSettings?.remoteModes),
      dailyLimit: Math.min(
        10,
        Math.max(1, Number(agentSettings?.dailyLimit) || 5),
      ),
    },
    resume: valid
      ? {
          id: String(resume.id),
          fileName: text(resume.fileName) || 'resume.pdf',
          mimeType: mime,
          size: bytes.length,
          sha256: hash(bytes),
        }
      : null,
  };
  return {
    data,
    bytes: valid ? bytes : null,
    digest: hash(JSON.stringify(data)),
  };
}
function validateSnapshot(record, expected) {
  if (
    !record ||
    record.digest !== expected.digest ||
    hash(JSON.stringify(record.data)) !== expected.digest ||
    record.data.recordKey !== expected.data.recordKey
  )
    throw Error('Drive record is stale or was modified outside ApplyOne.');
  return record.data;
}
module.exports = { snapshot, validateSnapshot, bufferOf, hash };
