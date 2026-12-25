'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const runtime = require('../../src/config/serverless-runtime.js');
const { embeddedScheduleEnabled } = require('../../src/agent/worker-role.js');

test('serverless is automatic on Vercel and never starts embedded timers', () => {
  for (const env of [{VERCEL:'1'}, {APPLYONE_SERVERLESS:'true'}]) {
    assert.equal(runtime.isServerlessRuntime(env), true);
    assert.deepEqual(runtime.scheduleOptions(env), {cronJobs:false,intervals:false,timeouts:false});
    assert.equal(embeddedScheduleEnabled({...env,APPLYONE_AUTOMATION_MODE:'embedded'}),false);
  }
  assert.equal(embeddedScheduleEnabled({}),true);
  assert.equal(embeddedScheduleEnabled({APPLYONE_AUTOMATION_MODE:'external'}),false);
  assert.deepEqual(runtime.scheduleOptions({}), {});
});

test('serverless validates required names and strict HTTPS origins without secret output', () => {
  const fixture = {
    VERCEL:'1', MONGODB_URI:'mongodb+srv://synthetic.example/applyone',
    DATABASE_URL:'postgresql://synthetic.example/applyone', JWT_SECRET:'synthetic-fixture-not-real'.repeat(2),
    FRONTEND_URL:'https://www.applyone.co.in, https://applyone.co.in',
  };
  assert.deepEqual(runtime.serverlessConfigurationIssues(fixture),[]);
  assert.deepEqual(runtime.serverlessConfigurationIssues({}),[]);
  for (const origin of ['*','http://www.applyone.co.in','https://www.applyone.co.in/api/v1','https://localhost:3000','https://name:secret@example.test','https://example.test?query=true']) {
    const issues=runtime.serverlessConfigurationIssues({...fixture,FRONTEND_URL:origin});
    assert.deepEqual(issues,['FRONTEND_URL (exact HTTPS origins)']);
    assert.ok(!issues.join(',').includes(origin));
  }
  assert.ok(runtime.serverlessConfigurationIssues({...fixture,LOCAL_ONLY:'true'}).includes('LOCAL_ONLY must not be true'));
  assert.ok(runtime.serverlessConfigurationIssues({...fixture,JWT_SECRET:'bad-secret'}).includes('JWT_SECRET (minimum length 32)'));
});

test('serverless uses conservative pools and 4 MB file cap, preserves local defaults', () => {
  assert.deepEqual(runtime.mongoPoolOptions({VERCEL:'1'}),{maxPoolSize:5,minPoolSize:0,serverSelectionTimeoutMS:10000});
  assert.deepEqual(runtime.mongoPoolOptions({}),{});
  assert.equal(runtime.postgresPoolOptions().max,2);
  assert.equal(runtime.uploadSizeLimitMb({VERCEL:'1',MAX_UPLOAD_SIZE_MB:'10'}),4);
  assert.equal(runtime.uploadSizeLimitMb({VERCEL:'1',MAX_UPLOAD_SIZE_MB:'2'}),2);
  assert.equal(runtime.uploadSizeLimitMb({}),10);
  assert.equal(runtime.uploadSizeLimitMb({MAX_UPLOAD_SIZE_MB:'invalid'}),10);
});

test('native Vercel backend preset declares Prisma generation, no SPA fallback', () => {
  const config = JSON.parse(readFileSync(resolve(__dirname,'../../vercel.json'),'utf8'));
  assert.equal(config.framework,'nestjs');
  assert.match(config.installCommand,/npm ci.*npm run prisma:generate/);
  assert.equal(config.rewrites,undefined);
  assert.equal(config.outputDirectory,undefined);
});

test('compiled Prisma providers share one tiny pg pool and clean it up when unused', () => {
  // Isolated synthetic config. We instantiate adapters, never connect to a database.
  const result = spawnSync(process.execPath,['-e',`
    const assert=require('node:assert/strict');
    require('reflect-metadata');
    const {PrismaService}=require('./dist/src/database/prisma.service.js');
    (async()=>{
      const a=new PrismaService(),b=new PrismaService();
      const pool=a.serverlessPool;
      assert.ok(pool);
      assert.equal(pool,b.serverlessPool);
      assert.equal(pool.options.max,2);
      await a.onModuleDestroy(); assert.equal(pool.ended,false);
      await b.onModuleDestroy(); assert.equal(pool.ended,true);
      console.log('shared pool lifecycle verified');
    })().catch(e=>{console.error(e.message);process.exitCode=1});
  `],{cwd:resolve(__dirname,'../..'),env:{PATH:process.env.PATH,APPLYONE_SERVERLESS:'true',DATABASE_URL:'postgresql://synthetic:synthetic@127.0.0.1:9/synthetic'},encoding:'utf8',timeout:10000});
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/shared pool lifecycle verified/);
});
