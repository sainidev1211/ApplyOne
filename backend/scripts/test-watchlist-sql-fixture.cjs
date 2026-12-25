'use strict';
// Actual Nest watchlist HTTP endpoints + real isolated PGlite job rows.
// Mongo persistence is deliberately simulated in this cloud-only fixture.
const assert=require('node:assert/strict'),request=require('supertest');
const {Test}=require('@nestjs/testing'),{UnauthorizedException}=require('@nestjs/common');
const {PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg');
const {SavedJobsService,SavedJobsController}=require('../dist/src/saved-jobs/saved-jobs.module.js');
const {JwtAuthGuard}=require('../dist/src/auth/guards/jwt-auth.guard.js');
const connectionString=process.env.DATABASE_URL;if(connectionString!=='postgresql://postgres@127.0.0.1:55432/postgres?connection_limit=1')throw Error('Isolated SQL only.');
const p=new PrismaClient({adapter:new PrismaPg({connectionString,max:1})});const records=new Map();
const key=q=>q.userId+'|'+q.jobId;
const matches=(r,q)=>r.userId===q.userId&&(!q.jobId||(typeof q.jobId==='object'?q.jobId.$in.includes(r.jobId):r.jobId===q.jobId));
const collection={
 createIndex:async()=>{},findOne:async q=>records.has(key(q))?structuredClone(records.get(key(q))):null,
 updateOne:async(q,u,o)=>{const existing=records.get(key(q));if(existing){Object.assign(existing,u.$set||{});return {matchedCount:1};}if(o?.upsert){records.set(key(q),structuredClone(u.$setOnInsert));return {matchedCount:0,upsertedCount:1};}return{matchedCount:0};},
 deleteOne:async q=>({deletedCount:records.delete(key(q))?1:0}),
 find(q){let rows=[...records.values()].filter(r=>matches(r,q)).map(r=>structuredClone(r));return {sort(){return this;},skip(n){rows=rows.slice(n);return this;},limit(n){rows=rows.slice(0,n);return this;},toArray:async()=>rows};},
 countDocuments:async q=>[...records.values()].filter(r=>matches(r,q)).length
};
(async()=>{
 await p.$connect();const job=await p.job.findFirst({where:{title:'Engineering Intern',company:{name:'Controlled Local SQL Test Company'},status:'ACTIVE'}});assert.ok(job,'Controlled SQL fixture required');
 const service=new SavedJobsService({collection:()=>collection},p);const mod=await Test.createTestingModule({controllers:[SavedJobsController],providers:[{provide:SavedJobsService,useValue:service}]}).overrideGuard(JwtAuthGuard).useValue({canActivate(ctx){const r=ctx.switchToHttp().getRequest();const owner=r.get('x-fixture-owner');if(!owner)throw new UnauthorizedException();r.user={id:owner,role:owner==='admin'?'ADMIN':'USER'};return true;}}).compile();
 const app=mod.createNestApplication();await app.init();const server=app.getHttpServer();
 try{
  await request(server).post('/saved-jobs/'+job.id).expect(401);
  await request(server).post('/saved-jobs/'+job.id).set('x-fixture-owner','admin').expect(403);
  await Promise.all([request(server).post('/saved-jobs/'+job.id).set('x-fixture-owner','candidate-A').expect(201),request(server).post('/saved-jobs/'+job.id).set('x-fixture-owner','candidate-A').expect(201)]);
  const d=new Date().toISOString().slice(0,10);
  await request(server).patch('/saved-jobs/'+job.id).set('x-fixture-owner','candidate-A').send({notes:'Controlled follow-up only',followUpDate:d}).expect(200);
  const a=await request(server).get('/saved-jobs').set('x-fixture-owner','candidate-A').expect(200);assert.equal(a.body.total,1);assert.equal(a.body.items[0].status,'OPEN');assert.ok(a.body.items[0].due);assert.equal(a.body.items[0].notes,'Controlled follow-up only');
  const b=await request(server).get('/saved-jobs').set('x-fixture-owner','candidate-B').expect(200);assert.equal(b.body.total,0);
  await request(server).patch('/saved-jobs/'+job.id).set('x-fixture-owner','candidate-B').send({notes:'Not allowed'}).expect(404);
  await p.job.update({where:{id:job.id},data:{status:'CLOSED'}});
  const closed=await request(server).get('/saved-jobs').set('x-fixture-owner','candidate-A').expect(200);assert.equal(closed.body.items[0].status,'CLOSED');assert.equal(closed.body.items[0].applyUrl,null);assert.equal(closed.body.items[0].notes,'Controlled follow-up only');
  await request(server).delete('/saved-jobs/'+job.id).set('x-fixture-owner','candidate-A').expect(200);
  const empty=await request(server).get('/saved-jobs').set('x-fixture-owner','candidate-A').expect(200);assert.equal(empty.body.total,0);
  console.log('PASS actual Nest saved-job HTTP routes + real SQL status resolution with simulated owner-scoped Mongo: no duplicate, private follow-up, due, owner isolation, closed listing hides link and unsave. No external sends.');
 }finally{await p.job.update({where:{id:job.id},data:{status:'ACTIVE'}});await app.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>p.$disconnect());
