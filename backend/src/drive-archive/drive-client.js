'use strict';
const { randomUUID } = require('node:crypto');
const DRIVE = 'https://www.googleapis.com/drive/v3',
  UPLOAD = 'https://www.googleapis.com/upload/drive/v3',
  SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const idPattern = /^[A-Za-z0-9_-]{8,200}$/;
const fileFields =
  'id,name,mimeType,parents,owners(emailAddress),permissions(type,role,emailAddress),trashed,driveId,appProperties';
const settings = (env) => ({
  folderId: env.DRIVE_ARCHIVE_FOLDER_ID,
  owner: env.DRIVE_ARCHIVE_OWNER_EMAIL?.trim().toLowerCase(),
  adminLogin: env.DRIVE_ARCHIVE_ADMIN_LOGIN_EMAIL?.trim().toLowerCase(),
  clientId: env.DRIVE_ARCHIVE_CLIENT_ID,
  clientSecret: env.DRIVE_ARCHIVE_CLIENT_SECRET,
  refreshToken: env.DRIVE_ARCHIVE_REFRESH_TOKEN,
  sheetsEnabled: env.DRIVE_ARCHIVE_SHEETS_ENABLED === 'true',
});
function configured(config) {
  return Boolean(
    idPattern.test(config.folderId || '') &&
    config.owner &&
    config.adminLogin &&
    config.clientId &&
    config.clientSecret &&
    config.refreshToken,
  );
}
function assertPrivate(file, owner, parent) {
  if (
    !file ||
    file.trashed ||
    file.driveId ||
    !Array.isArray(file.owners) ||
    file.owners.length !== 1 ||
    file.owners[0].emailAddress?.toLowerCase() !== owner
  )
    throw Error(
      'Archive must be owned by the designated administrator in private My Drive.',
    );
  if (
    !Array.isArray(file.permissions) ||
    file.permissions.length !== 1 ||
    file.permissions[0].type !== 'user' ||
    file.permissions[0].role !== 'owner' ||
    file.permissions[0].emailAddress?.toLowerCase() !== owner
  )
    throw Error(
      'Archive access must be restricted to the designated owner only.',
    );
  if (
    parent &&
    (!Array.isArray(file.parents) ||
      file.parents.length !== 1 ||
      file.parents[0] !== parent)
  )
    throw Error('Archive file is not inside its expected private folder.');
  return file;
}
class DriveClient {
  constructor(config, fetcher = fetch) {
    this.config = config;
    this.fetch = fetcher;
    this.access = null;
    this.expires = 0;
  }
  async token() {
    if (!configured(this.config))
      throw Error('Private Drive archive is not configured.');
    if (this.access && this.expires > Date.now() + 30000) return this.access;
    const res = await this.fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        refresh_token: this.config.refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    });
    if (!res.ok) throw Error('Drive owner authorization unavailable.');
    const body = await res.json();
    if (!body.access_token) throw Error('Drive access token unavailable.');
    this.access = body.access_token;
    this.expires = Date.now() + (Number(body.expires_in) || 300) * 1000;
    return this.access;
  }
  async request(url, options = {}) {
    // All caller paths are constructed against fixed Google endpoints; credentials never leave Google.
    if (!url.startsWith(`${DRIVE}/`) && !url.startsWith(`${UPLOAD}/`) &&
        !(this.config.sheetsEnabled && url.startsWith(`${SHEETS}/`)))
      throw Error('Invalid Drive request target.');
    const access = await this.token();
    const res = await this.fetch(url, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${access}` },
      signal: AbortSignal.timeout(20000),
      redirect: 'error',
    });
    if (!res.ok)
      throw Error(`Drive archive request failed (HTTP ${res.status}).`);
    return res;
  }
  async info(id) {
    if (!idPattern.test(id)) throw Error('Invalid Drive file ID');
    return (
      await this.request(
        `${DRIVE}/files/${encodeURIComponent(id)}?fields=${encodeURIComponent(fileFields)}`,
      )
    ).json();
  }
  async verifyRoot() {
    const about = await (
      await this.request(`${DRIVE}/about?fields=user(emailAddress)`)
    ).json();
    if (about.user?.emailAddress?.toLowerCase() !== this.config.owner)
      throw Error('Drive identity does not match the archive owner.');
    const root = assertPrivate(
      await this.info(this.config.folderId),
      this.config.owner,
    );
    if (root.mimeType !== 'application/vnd.google-apps.folder')
      throw Error('Archive root must be a Drive folder.');
    return root;
  }
  async verifiedChild(id, parent) {
    return assertPrivate(await this.info(id), this.config.owner, parent);
  }
  async find(parent, recordKey, kind) {
    if (
      !idPattern.test(parent) ||
      !/^[A-Za-z0-9_-]{8,100}$/.test(recordKey) ||
      !['folder', 'record', 'resume', 'sheet'].includes(kind)
    )
      throw Error('Invalid archive lookup');
    const q = `'${parent}' in parents and trashed = false and appProperties has { key='archiveRecord' and value='${recordKey}' } and appProperties has { key='kind' and value='${kind}' }`;
    const body = await (
      await this.request(
        `${DRIVE}/files?${new URLSearchParams({ q, fields: `nextPageToken,files(${fileFields})`, pageSize: '10' })}`,
      )
    ).json();
    if (body.nextPageToken || (body.files || []).length > 1)
      throw Error(
        'Multiple archive records found; owner must inspect the private folder.',
      );
    return body.files?.length
      ? assertPrivate(body.files[0], this.config.owner, parent)
      : null;
  }
  async ensureFolder(root, recordKey) {
    const existing = await this.find(root, recordKey, 'folder');
    if (existing) {
      if (existing.mimeType !== 'application/vnd.google-apps.folder')
        throw Error('Archive folder type invalid');
      return existing.id;
    }
    const metadata = {
      name: `Applicant-${recordKey}`,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [root],
      appProperties: { archiveRecord: recordKey, kind: 'folder' },
    };
    const created = await (
      await this.request(`${DRIVE}/files?fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(metadata),
      })
    ).json();
    return (await this.verifiedChild(created.id, root)).id;
  }
  async ensureSpreadsheet(parent, recordKey) {
    if (!this.config.sheetsEnabled) throw Error('Application log is not configured.');
    // Parent folder and app record must match even before creating a new file.
    const folder = await this.verifiedChild(parent, this.config.folderId);
    if (folder.mimeType !== 'application/vnd.google-apps.folder' ||
        folder.appProperties?.archiveRecord !== recordKey || folder.appProperties?.kind !== 'folder')
      throw Error('Invalid applicant archive folder');
    const old = await this.find(parent, recordKey, 'sheet');
    const mimeType = 'application/vnd.google-apps.spreadsheet';
    let id = old?.id;
    if (!id) {
      const created = await (await this.request(`${DRIVE}/files?fields=id&ignoreDefaultVisibility=true`, {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({name:'Application log', mimeType, parents:[parent],
          appProperties:{archiveRecord:recordKey,kind:'sheet'}}),
      })).json();
      id = created.id;
    }
    const file = await this.verifiedChild(id, parent);
    if (file.mimeType !== mimeType || file.appProperties?.archiveRecord !== recordKey ||
        file.appProperties?.kind !== 'sheet')
      throw Error('Invalid applicant application log');
    return file.id;
  }
  async put(parent, recordKey, kind, name, mime, bytes) {
    const existing = await this.find(parent, recordKey, kind);
    const boundary = `applyone_${randomUUID().replaceAll('-', '')}`;
    const meta = {
      name,
      mimeType: mime,
      appProperties: { archiveRecord: recordKey, kind },
      ...(!existing ? { parents: [parent] } : {}),
    };
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`,
      ),
      Buffer.from(bytes),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const response = await this.request(
      `${UPLOAD}/files${existing ? `/${existing.id}` : ''}?uploadType=multipart&fields=id`,
      {
        method: existing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      },
    );
    const saved = await response.json();
    return (await this.verifiedChild(saved.id, parent)).id;
  }
  async download(id, parent) {
    await this.verifiedChild(id, parent);
    const res = await this.request(`${DRIVE}/files/${id}?alt=media`);
    if (Number(res.headers?.get('content-length') || 0) > 12 * 1024 * 1024)
      throw Error('Archive file is too large.');
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > 12 * 1024 * 1024)
      throw Error('Archive file is too large.');
    return bytes;
  }
  async removeKnown(parent, recordKey, kind) {
    const file = await this.find(parent, recordKey, kind);
    if (file) {
      if (kind === 'sheet' && (file.mimeType !== 'application/vnd.google-apps.spreadsheet' || file.appProperties?.archiveRecord !== recordKey || file.appProperties?.kind !== 'sheet'))
        throw Error('Refusing to remove an unrelated spreadsheet');
      if (kind === 'folder') {
        const children = await (
          await this.request(
            `${DRIVE}/files?${new URLSearchParams({ q: `'${file.id}' in parents and trashed = false`, fields: 'files(id),nextPageToken', pageSize: '10' })}`,
          )
        ).json();
        if (children.nextPageToken || children.files?.length)
          throw Error(
            'Archive folder contains other files; owner must review it before deleting.',
          );
      }
      await this.request(`${DRIVE}/files/${file.id}`, { method: 'DELETE' });
    }
  }
}
module.exports = { DriveClient, settings, configured, assertPrivate };
