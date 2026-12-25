'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const { Test } = require('@nestjs/testing');
const request = require('supertest');
const { UnauthorizedException } = require('@nestjs/common');
const {
  DriveArchiveController,
  DriveArchiveService,
} = require('../../dist/src/drive-archive/drive-archive.module.js');
const {
  JwtAuthGuard,
} = require('../../dist/src/auth/guards/jwt-auth.guard.js');
test('private archive HTTP endpoints deny unauthenticated requests, candidates and unauthorized admins', async () => {
  let readActor;
  const service = Object.create(DriveArchiveService.prototype);
  service.onModuleInit = async () => {};
  service.config = {
    owner: 'owner@example.test',
    adminLogin: 'admin@example.test',
    folderId: 'privateRoot123',
    clientId: 'fixture',
    clientSecret: 'fixture',
    refreshToken: 'fixture',
  };
  service.own = async (id) => ({ owner: id, configured: true });
  service.adminList = async (actor) => ({ records: [], actor });
  service.adminRead = async (actor, key, download) => {
    readActor = actor;
    return download
      ? {
          data: Buffer.from('synthetic'),
          name: 'resume.pdf',
          mime: 'application/pdf',
        }
      : { data: { key } };
  };
  const mod = await Test.createTestingModule({
    controllers: [DriveArchiveController],
    providers: [{ provide: DriveArchiveService, useValue: service }],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate(ctx) {
        const req = ctx.switchToHttp().getRequest();
        const role = req.get('x-fixture-role');
        if (!role) throw new UnauthorizedException();
        const email = req.get('x-fixture-email') || 'candidate@example.test';
        req.user = { id: email, role, email };
        return true;
      },
    })
    .compile();
  const app = mod.createNestApplication();
  app.setGlobalPrefix('api/v1');
  await app.init();
  try {
    const server = app.getHttpServer();
    await request(server).get('/api/v1/archive/admin/key/resume').expect(401);
    await request(server)
      .get('/api/v1/archive/admin/key')
      .set('x-fixture-role', 'USER')
      .expect(403);
    await request(server)
      .get('/api/v1/archive/admin')
      .set('x-fixture-role', 'ADMIN')
      .set('x-fixture-email', 'other@example.test')
      .expect(403);
    await request(server)
      .get('/api/v1/archive')
      .set('x-fixture-role', 'USER')
      .expect(200)
      .expect((r) => assert.equal(r.body.owner, 'candidate@example.test'));
    await request(server)
      .get('/api/v1/archive/admin/key/resume')
      .set('x-fixture-role', 'ADMIN')
      .set('x-fixture-email', 'admin@example.test')
      .expect(200)
      .expect('Cache-Control', 'no-store');
    assert.equal(readActor, 'admin@example.test');
  } finally {
    await app.close();
  }
});
