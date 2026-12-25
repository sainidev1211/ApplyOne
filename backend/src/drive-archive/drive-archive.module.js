'use strict';
const {
  Module,
  Injectable,
  Inject,
  Controller,
  UseGuards,
  Get,
  Post,
  Req,
  Body,
  Param,
  Res,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
  Logger,
} = require('@nestjs/common');
const { InjectConnection } = require('@nestjs/mongoose');
const { Cron } = require('@nestjs/schedule');
const { randomUUID } = require('node:crypto');
const { JwtAuthGuard } = require('../auth/guards/jwt-auth.guard.js');
const drive = require('./drive-client.js');
const sheets = require('./sheets-log.js');
const { snapshot, validateSnapshot, hash } = require('./archive-core.js');
const retentionDays = 180;
const projection = {
  fullName: 1,
  email: 1,
  phone: 1,
  accountType: 1,
  country: 1,
  city: 1,
  bio: 1,
  linkedinUrl: 1,
  githubUrl: 1,
  portfolioUrl: 1,
  employmentTypes: 1,
  expectedPackageInternship: 1,
  expectedPackageFullTime: 1,
  expectedPackagePartTime: 1,
  resumes: { $elemMatch: { isDefault: true, status: 'ACTIVE' } },
};
class DriveArchiveService {
  constructor(connection) {
    this.records = connection.collection('private_drive_archive_records');
    this.users = connection.collection('users');
    this.agents = connection.collection('application_agent_accounts');
    this.historyConnection=connection;
    this.audit = connection.collection('private_drive_archive_audit');
    this.config = drive.settings(process.env);
    this.client = new drive.DriveClient(this.config);
    this.logger = new Logger('PrivateDriveArchive');
  }
  async onModuleInit() {
    await this.records.createIndex({ recordKey: 1 }, { unique: true });
    await this.records.createIndex({ enabled: 1, expiresAt: 1 });
    await this.audit.createIndex(
      { createdAt: 1 },
      { expireAfterSeconds: 365 * 86400 },
    );
  }
  candidate(req) {
    if (req.user.role !== 'USER')
      throw new ForbiddenException('Candidate access required');
    return req.user.id;
  }
  owner(req, allowDisabled = false) {
    if (
      req.user.role === 'ADMIN' &&
      allowDisabled &&
      !drive.configured(this.config)
    )
      return req.user.id;
    if (
      req.user.role !== 'ADMIN' ||
      !this.config.adminLogin ||
      String(req.user.email).toLowerCase() !== this.config.adminLogin
    )
      throw new ForbiddenException(
        'Only the designated archive owner can view applicant archives.',
      );
    return req.user.id;
  }
  async log(action, recordKey, actor) {
    await this.audit.insertOne({
      action,
      recordKey,
      actor,
      createdAt: new Date(),
    });
  }
  async current(userId, key) {
    const [user, agent] = await Promise.all([
      this.users.findOne(
        { _id: userId, isActive: true, role: 'USER' },
        { projection },
      ),
      this.agents.findOne({ userId }, { projection: { settings: 1 } }),
    ]);
    if (!user) throw new NotFoundException('Candidate profile not found');
    return snapshot(user, agent?.settings, key);
  }
  async own(userId) {
    const record = await this.records.findOne({ _id: userId });
    const enabled = record?.enabled === true;
    const current = enabled
      ? await this.current(userId, record.recordKey)
      : null;
    return {
      configured: drive.configured(this.config),
      enabled,
      status: record?.status || 'NOT_ENABLED',
      syncedAt: record?.syncedAt || null,
      expiresAt: record?.expiresAt || null,
      retentionDays,
      profile: current?.data || null,
      current: !!current && record.digest === current.digest,
      applicationLog: {
        configured: sheets.configured(this.config, drive.configured),
        enabled: enabled && record?.applicationLogEnabled === true,
        status: record?.applicationLogStatus || 'NOT_ENABLED',
        syncedAt: record?.applicationLogSyncedAt || null,
      },
    };
  }
  async consent(userId, body) {
    if (body?.consent !== true)
      throw new BadRequestException(
        'Explicit private archive consent is required',
      );
    if (!drive.configured(this.config))
      throw new BadRequestException(
        'The administrator has not configured a private Drive archive.',
      );
    if (body?.applicationLogConsent === true && !sheets.configured(this.config, drive.configured))
      throw new BadRequestException('Private Google Sheets log is not configured.');
    await this.client.verifyRoot();
    const now = new Date();
    const current = await this.records.findOne({ _id: userId });
    if (body?.applicationLogConsent === true && current?.applicationLogStatus === 'DELETE_PENDING')
      throw new BadRequestException('Previous application log removal is pending.');
    if (current?.status === 'DELETE_PENDING')
      throw new BadRequestException(
        'Previous archive removal is pending. Try again after deletion.',
      );
    await this.records.updateOne(
      { _id: userId },
      {
        $set: {
          enabled: true,
          status: 'PENDING',
          consentVersion: 1,
          ...(body?.applicationLogConsent === true ? {applicationLogEnabled: true, applicationLogStatus: 'PENDING', applicationLogConsentedAt: now} : {}),
          consentedAt: now,
          expiresAt: new Date(now.getTime() + retentionDays * 86400000),
        },
        $setOnInsert: { recordKey: randomUUID() },
      },
      { upsert: true },
    );
    const record = await this.records.findOne({ _id: userId });
    await this.log('CONSENT', record.recordKey, userId);
    return this.sync(userId);
  }
  async applicationLogConsent(userId, body) {
    if (body?.consent !== true && body?.consent !== false)
      throw new BadRequestException('Explicit application log consent or withdrawal is required.');
    const active = { _id:userId, enabled:true, expiresAt:{$gt:new Date()} };
    const record = await this.records.findOne(active);
    if (!record) throw new BadRequestException('An active private archive is required.');
    if (body.consent) {
      if (!sheets.configured(this.config, drive.configured))
        throw new BadRequestException('Private Google Sheets log is not configured.');
      if (record.applicationLogStatus === 'DELETE_PENDING')
        throw new BadRequestException('Previous application log removal is pending.');
      await this.client.verifyRoot();
    }
    const result = await this.records.updateOne(active, {$set: body.consent
      ? {applicationLogEnabled:true,applicationLogStatus:'PENDING',applicationLogConsentedAt:new Date()}
      : {applicationLogEnabled:false,applicationLogStatus:'DELETE_PENDING',applicationLogRevokedAt:new Date()}});
    if (!result.matchedCount) throw new BadRequestException('Active archive consent no longer available.');
    await this.log(body.consent ? 'APPLICATION_LOG_CONSENT' : 'APPLICATION_LOG_REVOKE',record.recordKey,userId);
    return this.sync(userId);
  }
  async syncApplicationLog(userId, record, folder, lease) {
    const owned = { _id:userId, enabled:true, lease, expiresAt:{$gt:new Date()} };
    const latest = await this.records.findOne(owned);
    if (!latest) return;
    try {
      if (latest.applicationLogEnabled !== true) {
        if (latest.applicationLogStatus === 'DELETE_PENDING' || latest.applicationLogId) {
          await this.client.removeKnown(folder, record.recordKey, 'sheet');
          await this.records.updateOne({...owned,applicationLogEnabled:false},{
            $set:{applicationLogStatus:'DELETED'},
            $unset:{applicationLogId:'',applicationLogDigest:'',applicationLogSyncedAt:''},
          });
        }
        return;
      }
      if (!sheets.configured(this.config, drive.configured)) return;
      const still = async () => !!(await this.records.findOne({...owned,
        applicationLogEnabled:true,expiresAt:{$gt:new Date()}}));
      // Read ONLY this candidate account and projection. No profile or resume data is sent.
      const agent = await this.agents.findOne({userId},{projection:{tasks:1}});
      const {loadArchivedTasks,merge}=require('../agent/task-archive.js');
      const rows = sheets.logRows(merge(agent?.tasks||[],await loadArchivedTasks(this.historyConnection,userId)));
      const id = await sheets.writeLog(this.client, folder, record.recordKey, rows, still);
      if (id) await this.records.updateOne({...owned,applicationLogEnabled:true},{
        $set:{applicationLogId:id,applicationLogDigest:sheets.logDigest(rows),
          applicationLogStatus:'SYNCED',applicationLogSyncedAt:new Date()},
      });
    } catch {
      this.logger.warn('Private Google Sheets log sync unsuccessful; canonical application records retained.');
      await this.records.updateOne({...owned,applicationLogEnabled:true},
        {$set:{applicationLogStatus:'SYNC_FAILED'}});
    }
  }
  async sync(userId) {
    if (!drive.configured(this.config)) return this.own(userId);
    const now = new Date();
    const lease = randomUUID();
    const record = await this.records.findOneAndUpdate(
      {
        _id: userId,
        enabled: true,
        expiresAt: { $gt: now },
        $or: [
          { leaseUntil: { $lte: now } },
          { leaseUntil: { $exists: false } },
        ],
      },
      { $set: { lease, leaseUntil: new Date(now.getTime() + 600000) } },
      { returnDocument: 'after' },
    );
    if (!record) return this.own(userId);
    try {
      const root = await this.client.verifyRoot();
      const current = await this.current(userId, record.recordKey);
      const still = () =>
        this.records.findOne({ _id: userId, enabled: true, lease });
      if (!(await still())) return this.own(userId);
      const folder = await this.client.ensureFolder(root.id, record.recordKey);
      let resumeId = null;
      if (current.data.resume && current.bytes) {
        if (!(await still())) return this.own(userId);
        const old = await this.client.find(folder, record.recordKey, 'resume');
        if (old && record.digest === current.digest) {
          try {
            if (
              hash(await this.client.download(old.id, folder)) ===
              current.data.resume.sha256
            )
              resumeId = old.id;
          } catch {}
        }
        if (!resumeId)
          resumeId = await this.client.put(
            folder,
            record.recordKey,
            'resume',
            current.data.resume.fileName,
            current.data.resume.mimeType,
            current.bytes,
          );
      } else await this.client.removeKnown(folder, record.recordKey, 'resume');
      if (!(await still())) return this.own(userId);
      let recordFile = await this.client.find(
        folder,
        record.recordKey,
        'record',
      );
      const content = {
        data: current.data,
        digest: current.digest,
        resumeId,
        resumePrivateLink: resumeId
          ? `https://drive.google.com/file/d/${resumeId}/view`
          : null,
      };
      if (recordFile && record.digest === current.digest) {
        try {
          const saved = JSON.parse(
            (await this.client.download(recordFile.id, folder)).toString(),
          );
          validateSnapshot(saved, current);
          if (saved.resumeId !== resumeId) recordFile = null;
        } catch {
          recordFile = null;
        }
      } else recordFile = null;
      const recordFileId =
        recordFile?.id ||
        (await this.client.put(
          folder,
          record.recordKey,
          'record',
          'Applicant record.json',
          'application/json',
          Buffer.from(JSON.stringify(content, null, 2)),
        ));
      await this.syncApplicationLog(userId, record, folder, lease);
      await this.records.updateOne(
        { _id: userId, enabled: true, lease },
        {
          $set: {
            folderId: folder,
            recordFileId,
            resumeId,
            digest: current.digest,
            status: 'SYNCED',
            syncedAt: now,
            ...(record.digest !== current.digest
              ? {
                  expiresAt: new Date(now.getTime() + retentionDays * 86400000),
                }
              : {}),
          },
        },
      );
    } catch {
      this.logger.warn(
        'Private Drive sync failed; canonical applicant data retained.',
      );
      await this.records.updateOne(
        { _id: userId, enabled: true, lease },
        { $set: { status: 'SYNC_FAILED' } },
      );
    } finally {
      await this.records.updateOne(
        { _id: userId, lease },
        { $unset: { lease: '', leaseUntil: '' } },
      );
    }
    return this.own(userId);
  }
  async loadCurrentProfile(userId) {
    // The agent never uses an edited or stale Drive record to override confirmed candidate facts.
    const record = await this.records.findOne({
      _id: userId,
      enabled: true,
      expiresAt: { $gt: new Date() },
    });
    if (!record || !drive.configured(this.config)) return null;
    const current = await this.current(userId, record.recordKey);
    if (record.digest !== current.digest || record.status !== 'SYNCED')
      await this.sync(userId);
    const synced = await this.records.findOne({
      _id: userId,
      enabled: true,
      status: 'SYNCED',
    });
    if (!synced || synced.digest !== current.digest) return null;
    try {
      await this.client.verifyRoot();
      const folder = await this.client.verifiedChild(
        synced.folderId,
        this.config.folderId,
      );
      const data = JSON.parse(
        (await this.client.download(synced.recordFileId, folder.id)).toString(),
      );
      const safe = validateSnapshot(data, current);
      if (
        !(await this.records.findOne({
          _id: userId,
          enabled: true,
          digest: current.digest,
        }))
      )
        return null;
      return safe;
    } catch {
      return null;
    }
  }
  async revoke(userId, body) {
    if (body?.confirmDelete !== true)
      throw new BadRequestException(
        'Confirm archive deletion and consent withdrawal.',
      );
    const record = await this.records.findOne({ _id: userId });
    if (!record) return this.own(userId);
    await this.records.updateOne(
      { _id: userId },
      {
        $set: {
          enabled: false,
          status: 'DELETE_PENDING',
          applicationLogEnabled: false,
          applicationLogStatus: 'DELETE_PENDING',
          revokedAt: new Date(),
        },
      },
    );
    await this.log('REVOKE', record.recordKey, userId);
    await this.cleanup(userId);
    return this.own(userId);
  }
  async cleanup(userId) {
    const now = new Date();
    const lease = randomUUID();
    const rec = await this.records.findOneAndUpdate(
      {
        _id: userId,
        enabled: false,
        status: 'DELETE_PENDING',
        $or: [
          { leaseUntil: { $lte: now } },
          { leaseUntil: { $exists: false } },
        ],
      },
      { $set: { lease, leaseUntil: new Date(now.getTime() + 600000) } },
      { returnDocument: 'after' },
    );
    if (!rec) return;
    try {
      const root = await this.client.verifyRoot();
      const folder = await this.client.find(root.id, rec.recordKey, 'folder');
      if (folder) {
        await this.client.removeKnown(folder.id, rec.recordKey, 'resume');
        await this.client.removeKnown(folder.id, rec.recordKey, 'record');
        await this.client.removeKnown(folder.id, rec.recordKey, 'sheet');
        await this.client.removeKnown(root.id, rec.recordKey, 'folder');
      }
      await this.records.updateOne(
        { _id: userId, enabled: false, lease },
        {
          $set: { status: 'DELETED', applicationLogStatus:'DELETED', applicationLogEnabled:false },
          $unset: {
            folderId: '',
            recordFileId: '',
            resumeId: '',
            digest: '',
            syncedAt: '',
            expiresAt: '',
            applicationLogId:'', applicationLogDigest:'', applicationLogSyncedAt:'',
          },
        },
      );
      await this.log('DELETE_COMPLETED', rec.recordKey, userId);
    } catch {
      this.logger.warn(
        'Private Drive archive deletion pending; access remains revoked.',
      );
    } finally {
      await this.records.updateOne(
        { _id: userId, lease },
        { $unset: { lease: '', leaseUntil: '' } },
      );
    }
  }
  async maintenance() {
    const now = new Date();
    await this.records.updateMany(
      { enabled: true, expiresAt: { $lte: now } },
      { $set: { enabled: false, status: 'DELETE_PENDING' } },
    );
    const records = await this.records
      .find({ status: 'DELETE_PENDING' }, { projection: { _id: 1 } })
      .limit(20)
      .toArray();
    await Promise.allSettled(records.map((r) => this.cleanup(r._id)));
    const stale = await this.records
      .find(
        {
          enabled: true,
          expiresAt: { $gt: now },
          $or: [
            { syncedAt: { $lt: new Date(now.getTime() - 3600000) } },
            { syncedAt: { $exists: false } },
            { applicationLogStatus: { $in: ['PENDING','DELETE_PENDING','SYNC_FAILED'] } },
          ],
        },
        { projection: { _id: 1 } },
      )
      .sort({ syncedAt: 1 })
      .limit(10)
      .toArray();
    await Promise.allSettled(
      stale.map(async (r) => {
        const user = await this.users.findOne(
          { _id: r._id, isActive: true, role: 'USER' },
          { projection: { _id: 1 } },
        );
        if (!user) {
          await this.records.updateOne(
            { _id: r._id },
            { $set: { enabled: false, status: 'DELETE_PENDING' } },
          );
          await this.cleanup(r._id);
        } else await this.sync(r._id);
      }),
    );
  }
  async adminList(actor) {
    if (!drive.configured(this.config))
      return { configured: false, records: [] };
    const records = await this.records
      .find(
        { enabled: true },
        { projection: { recordKey: 1, status: 1, syncedAt: 1, expiresAt: 1 } },
      )
      .sort({ syncedAt: -1 })
      .limit(100)
      .toArray();
    await this.log('ADMIN_LIST', null, actor);
    return {
      configured: drive.configured(this.config),
      records: records.map((r) => ({
        recordKey: r.recordKey,
        status: r.status,
        syncedAt: r.syncedAt,
        expiresAt: r.expiresAt,
      })),
    };
  }
  async adminRead(actor, key, download = false) {
    const record = await this.records.findOne({
      recordKey: key,
      enabled: true,
      status: 'SYNCED',
      expiresAt: { $gt: new Date() },
    });
    if (!record) throw new NotFoundException('Active archive not available');
    const current = await this.current(record._id, key);
    if (record.digest !== current.digest)
      throw new BadRequestException(
        'Archive is stale. Candidate must sync the current profile.',
      );
    await this.client.verifyRoot();
    const folder = await this.client.verifiedChild(
      record.folderId,
      this.config.folderId,
    );
    const content = JSON.parse(
      (await this.client.download(record.recordFileId, folder.id)).toString(),
    );
    const data = validateSnapshot(content, current);
    if (!(await this.records.findOne({ recordKey: key, enabled: true })))
      throw new NotFoundException('Archive access revoked');
    await this.log(
      download ? 'ADMIN_RESUME_READ' : 'ADMIN_RECORD_READ',
      key,
      actor,
    );
    if (download) {
      if (!data.resume || content.resumeId !== record.resumeId)
        throw new NotFoundException('Archived resume missing');
      const bytes = await this.client.download(record.resumeId, folder.id);
      if (hash(bytes) !== data.resume.sha256)
        throw new BadRequestException(
          'Archived resume was changed; sync again.',
        );
      if (!(await this.records.findOne({ recordKey: key, enabled: true })))
        throw new NotFoundException('Archive access revoked');
      return {
        data: bytes,
        name: data.resume.fileName,
        mime: data.resume.mimeType,
      };
    }
    let applicationLogPrivateLink = null;
    if (sheets.configured(this.config, drive.configured) && record.applicationLogEnabled === true && record.applicationLogStatus === 'SYNCED' && record.applicationLogId) {
      const file = await this.client.verifiedChild(record.applicationLogId, folder.id);
      if (file.mimeType === sheets.MIME && file.appProperties?.archiveRecord === key && file.appProperties?.kind === 'sheet' &&
        await this.records.findOne({recordKey:key,enabled:true,applicationLogEnabled:true,applicationLogId:file.id}))
        applicationLogPrivateLink = `https://docs.google.com/spreadsheets/d/${file.id}/edit`;
    }
    return {
      data,
      applicationLogPrivateLink,
      resumePrivateLink: record.resumeId
        ? `https://drive.google.com/file/d/${record.resumeId}/view`
        : null,
      syncedAt: record.syncedAt,
    };
  }
}
Injectable()(DriveArchiveService);
InjectConnection()(DriveArchiveService, undefined, 0);
Cron('0 30 * * * *')(
  DriveArchiveService.prototype,
  'maintenance',
  Object.getOwnPropertyDescriptor(DriveArchiveService.prototype, 'maintenance'),
);
class DriveArchiveController {
  constructor(service) {
    this.service = service;
  }
  own(req) {
    return this.service.own(this.service.candidate(req));
  }
  consent(req, body) {
    return this.service.consent(this.service.candidate(req), body);
  }
  sync(req) {
    return this.service.sync(this.service.candidate(req));
  }
  applicationLogConsent(req,body) {
    return this.service.applicationLogConsent(this.service.candidate(req),body);
  }
  revoke(req, body) {
    return this.service.revoke(this.service.candidate(req), body);
  }
  list(req) {
    return this.service.adminList(this.service.owner(req, true));
  }
  read(req, key) {
    return this.service.adminRead(this.service.owner(req), key);
  }
  async download(req, key, res) {
    const file = await this.service.adminRead(
      this.service.owner(req),
      key,
      true,
    );
    res.set({
      'Content-Type': file.mime,
      'Content-Disposition': `attachment; filename="${encodeURIComponent(file.name)}"`,
      'Cache-Control': 'no-store',
    });
    return res.send(file.data);
  }
}
Controller('archive')(DriveArchiveController);
UseGuards(JwtAuthGuard)(DriveArchiveController);
Inject(DriveArchiveService)(DriveArchiveController, undefined, 0);
const proto = DriveArchiveController.prototype;
const route = (dec, k) =>
  dec(proto, k, Object.getOwnPropertyDescriptor(proto, k));
route(Get(), 'own');
Req()(proto, 'own', 0);
route(Post('consent'), 'consent');
Req()(proto, 'consent', 0);
Body()(proto, 'consent', 1);
route(Post('application-log-consent'), 'applicationLogConsent');
Req()(proto,'applicationLogConsent',0);
Body()(proto,'applicationLogConsent',1);
route(Post('sync'), 'sync');
Req()(proto, 'sync', 0);
route(Post('revoke'), 'revoke');
Req()(proto, 'revoke', 0);
Body()(proto, 'revoke', 1);
route(Get('admin'), 'list');
Req()(proto, 'list', 0);
route(Get('admin/:key'), 'read');
Req()(proto, 'read', 0);
Param('key')(proto, 'read', 1);
route(Get('admin/:key/resume'), 'download');
Req()(proto, 'download', 0);
Param('key')(proto, 'download', 1);
Res()(proto, 'download', 2);
class DriveArchiveModule {}
Module({
  controllers: [DriveArchiveController],
  providers: [DriveArchiveService],
  exports: [DriveArchiveService],
})(DriveArchiveModule);
module.exports = {
  DriveArchiveModule,
  DriveArchiveService,
  DriveArchiveController,
};
