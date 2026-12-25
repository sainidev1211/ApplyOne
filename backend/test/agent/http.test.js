'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Test } = require('@nestjs/testing');
const request = require('supertest');
const {
  AgentController,
  AgentService,
} = require('../../dist/src/agent/agent.module.js');
const {
  JwtAuthGuard,
} = require('../../dist/src/auth/guards/jwt-auth.guard.js');
const { UnauthorizedException } = require('@nestjs/common');
// Tests Nest's real JavaScript controller and route metadata. Identity and data store are synthetic fixtures only.
test('agent HTTP routes enforce candidate scope and admin-only overview', async () => {
  let lastOwner = null;
  const service = Object.create(AgentService.prototype);
  service.onModuleInit = async () => {};
  service.get = async (id) => {
    lastOwner = id;
    return { settings: { enabled: false }, tasks: [] };
  };
  service.setControl=async(body,actor)=>({...body,actor});
  service.adminOverview = async () => ({ enabled: 1, states: { QUEUED: 2 } });
  service.save = async (id, body) => ({ id, body });
  service.recordManual = async (id, body) => ({ id, body });
  service.updateManual = async (id, key, body) => ({ id, key, body });
  const module = await Test.createTestingModule({
    controllers: [AgentController],
    providers: [{ provide: AgentService, useValue: service }],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate(ctx) {
        const req = ctx.switchToHttp().getRequest();
        const role = req.get('x-fixture-role');
        if (!role) throw new UnauthorizedException();
        req.user = { id: 'fixture-user', role };
        return true;
      },
    })
    .compile();
  const app = module.createNestApplication();
  app.setGlobalPrefix('api/v1');
  await app.init();
  try {
    await request(app.getHttpServer()).get('/api/v1/agent').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/agent')
      .set('x-fixture-role', 'ADMIN')
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/agent')
      .set('x-fixture-role', 'USER')
      .expect(200);
    assert.equal(lastOwner, 'fixture-user');
    await request(app.getHttpServer())
      .get('/api/v1/agent/admin/overview')
      .set('x-fixture-role', 'USER')
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/agent/admin/overview')
      .set('x-fixture-role', 'ADMIN')
      .expect(200)
      .expect((r) => assert.equal(r.body.enabled, 1));
    await request(app.getHttpServer()).post('/api/v1/agent/admin/config').set('x-fixture-role','USER').send({paused:false,dryRun:false}).expect(403);
    await request(app.getHttpServer()).post('/api/v1/agent/admin/config').set('x-fixture-role','ADMIN').send({paused:true,dryRun:true}).expect(201).expect(r=>assert.equal(r.body.actor,'fixture-user'));
    await request(app.getHttpServer()).post('/api/v1/agent/manual').send({confirmed:true}).expect(401);
    await request(app.getHttpServer()).post('/api/v1/agent/manual').set('x-fixture-role','ADMIN').send({confirmed:true}).expect(403);
    await request(app.getHttpServer()).post('/api/v1/agent/manual').set('x-fixture-role','USER').send({confirmed:true,userId:'someone-else'}).expect(201).expect(r=>assert.equal(r.body.id,'fixture-user'));
    await request(app.getHttpServer()).post('/api/v1/agent/manual/key').set('x-fixture-role','USER').send({confirmed:true,userId:'someone-else',status:'INTERVIEW'}).expect(201).expect(r=>assert.equal(r.body.id,'fixture-user'));
    await request(app.getHttpServer())
      .post('/api/v1/agent/settings')
      .set('x-fixture-role', 'USER')
      .send({ id: 'attacker', enabled: false })
      .expect(201)
      .expect((r) => assert.equal(r.body.id, 'fixture-user'));
  } finally {
    await app.close();
  }
});
