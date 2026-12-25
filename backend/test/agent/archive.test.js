'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const {
  snapshot,
  validateSnapshot,
} = require('../../src/drive-archive/archive-core.js');
const {
  DriveClient,
  assertPrivate,
  configured,
} = require('../../src/drive-archive/drive-client.js');
const config = {
  folderId: 'privateFolder123',
  owner: 'owner@example.test',
  adminLogin: 'admin@example.test',
  clientId: 'fake-client',
  clientSecret: 'fake-secret',
  refreshToken: 'fake-refresh-token',
};
const metadata = {
  id: config.folderId,
  mimeType: 'application/vnd.google-apps.folder',
  owners: [{ emailAddress: config.owner }],
  permissions: [{ type: 'user', role: 'owner', emailAddress: config.owner }],
  trashed: false,
};
const response = (data) => ({ ok: true, json: async () => data });
test('archive is disabled without all server-only credential settings', () => {
  assert.equal(configured({}), false);
  assert.equal(configured(config), true);
});
test('snapshot allowlists profile data and excludes passwords, OTPs, identity and payment fields', () => {
  const user = {
    fullName: 'Sample User',
    email: 'sample@example.test',
    phone: '123',
    passwordHash: 'SECRET',
    resetPasswordTokenHash: 'SECRET',
    otp: 'SECRET',
    paymentInfo: { card: 'SECRET' },
    identityNumber: 'SECRET',
    resumes: [
      {
        id: 'r',
        isDefault: true,
        status: 'ACTIVE',
        fileName: 'Resume.pdf',
        mimeType: 'application/pdf',
        fileData: Buffer.from('%PDF fixture'),
      },
    ],
  };
  const out = snapshot(
    user,
    { roles: ['AI intern'], skills: ['Python'], secret: 'SECRET' },
    'record-test',
  );
  assert(!JSON.stringify(out.data).includes('SECRET'));
  assert.equal(out.data.resume.id, 'r');
  assert.deepEqual(out.data.matching.roles, ['AI intern']);
  assert.equal(
    validateSnapshot({ digest: out.digest, data: out.data }, out).profile.email,
    user.email,
  );
  assert.throws(() =>
    validateSnapshot(
      {
        digest: out.digest,
        data: {
          ...out.data,
          profile: { ...out.data.profile, email: 'different@example.test' },
        },
      },
      out,
    ),
  );
  assert.throws(() =>
    validateSnapshot(
      { digest: out.digest, data: { ...out.data, recordKey: 'other' } },
      out,
    ),
  );
});
test('private ACL requires exact owner and no public, shared drive, group or additional user permissions', () => {
  assert.equal(assertPrivate(metadata, config.owner), metadata);
  for (const permission of [
    { type: 'anyone', role: 'reader' },
    { type: 'domain', role: 'reader' },
    { type: 'user', role: 'writer', emailAddress: 'other@example.test' },
  ])
    assert.throws(() =>
      assertPrivate(
        { ...metadata, permissions: [...metadata.permissions, permission] },
        config.owner,
      ),
    );
  assert.throws(() =>
    assertPrivate({ ...metadata, driveId: 'shared' }, config.owner),
  );
  assert.throws(() => assertPrivate(metadata, config.owner, 'otherParent'));
});
test('Drive root verification checks token account and ACL using only mock exact endpoints', async () => {
  const calls = [];
  const client = new DriveClient(config, async (url, options) => {
    calls.push(url);
    if (url.includes('oauth2'))
      return response({ access_token: 'synthetic', expires_in: 3600 });
    if (url.includes('about?'))
      return response({ user: { emailAddress: config.owner } });
    return response(metadata);
  });
  assert.equal((await client.verifyRoot()).id, config.folderId);
  assert.equal(calls.length, 3);
  assert(
    calls.every(
      (u) =>
        u.startsWith('https://oauth2.googleapis.com/') ||
        u.startsWith('https://www.googleapis.com/drive/v3/'),
    ),
  );
});
test('unauthorized account or shared folder prevents uploads before any file create', async () => {
  const calls = [];
  const client = new DriveClient(config, async (url, options) => {
    calls.push({ url, method: options.method });
    if (url.includes('oauth2'))
      return response({ access_token: 'synthetic', expires_in: 3600 });
    if (url.includes('about?'))
      return response({ user: { emailAddress: 'wrong@example.test' } });
    throw Error('Unexpected call');
  });
  await assert.rejects(client.verifyRoot(), /identity does not match/);
  assert.equal(calls.length, 2);
  assert(calls.every((c) => !c.url.includes('/upload/')));
});
