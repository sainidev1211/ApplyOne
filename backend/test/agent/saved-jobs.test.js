'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Test}=require('@nestjs/testing'),request=require('supertest');
const {UnauthorizedException}=require('@nestjs/common');
const {SavedJobsService,SavedJobsController,statusFor,metadata}=require('../../dist/src/saved-jobs/saved-jobs.module.js');
const {JwtAuthGuard}=require('../../dist/src/auth/guards/jwt-auth.guard.js');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
function fixture(){
 const now=new Date(),source={id:'src',companyId:'co',provider:'LEVER',boardUrl:'https://jobs.lever.co/example',isActive:true,lastSuccessAt:now};
 const jobs=[A,B].map((id,i)=>({id,title:'Intern '+i,companyId:'co',company:{name:'Example',isActive:true},location:'Remote',remoteMode:'REMOTE',employmentType:'INTERNSHIP',applyUrl:'https://jobs.lever.co/example/'+id+'/apply',sourceName:'LEVER',importSourceId:'src',lastSeenAt:now,status:'ACTIVE',expiresAt:new Date(+now+86400000),deletedAt:null}));
 const records=new Map(),indexes=[],queries={job:0,source:0};
 const key=(f)=>f.userId+'|'+f.jobId;
 const find=(f)=>[...records.values()].filter(r=>r.userId===f.userId&&(!f.jobId||f.jobId.$in?.includes(r.jobId)||f.jobId===r.jobId));
 const saved={createIndex:async(...i)=>indexes.push(i),findOne:async(f)=>records.get(key(f))||null,countDocuments:async f=>find(f).length,
   updateOne:async(f,u,o)=>{const k=key(f),r=records.get(k);if(!r&&o?.upsert)records.set(k,structuredClone(u.$setOnInsert));else if(r&&u.$set)Object.assign(r,u.$set);return {matchedCount:r?1:0};},
   deleteOne:async f=>records.delete(key(f)),find(f){let rows=find(f);return {sort(){rows=rows.sort((a,b)=>+b.savedAt-+a.savedAt||a.jobId.localeCompare(b.jobId));return this},skip(n){rows=rows.slice(n);return this},limit(n){rows=rows.slice(0,n);return this},async toArray(){return structuredClone(rows)}}}};
 const prisma={job:{findMany:async({where})=>{queries.job++;return jobs.filter(j=>where.id.in.includes(j.id))}},jobImportSource:{findMany:async()=>{queries.source++;return [source]}}};
 return {service:new SavedJobsService({collection:()=>saved},prisma),records,indexes,source,jobs,queries,now};
}
test('unique private watchlist, idempotent save, no employer application, bounded SQL resolution',async()=>{
 const {service,records,indexes,queries}=fixture();await service.onModuleInit();
 assert.deepEqual(indexes[0],[{userId:1,jobId:1},{unique:true}]);
 await Promise.all([service.save('a',A),service.save('a',A),service.save('b',A)]);
 await service.save('a',B);
 assert.equal(records.size,3);
 const today=new Date().toISOString().slice(0,10);
 await service.edit('a',A,{notes:'a private note',followUpDate:today});await service.save('a',A);
 queries.job=queries.source=0;const list=await service.list('a',1);
 assert.equal(list.total,2);assert.equal(queries.job,1);assert.equal(queries.source,1);
 assert.equal(list.items.find(i=>i.jobId===A).notes,'a private note');
 assert.equal(list.items.find(i=>i.jobId===A).due,true);
 assert.equal(list.items.find(i=>i.jobId===A).status,'OPEN');
 assert.equal(list.items.find(i=>i.jobId===A).applyUrl,'https://jobs.lever.co/example/'+A);
 assert.equal(list.items.find(i=>i.jobId===A).userId,undefined);
 assert.equal((await service.list('b',1)).items[0].notes,'');
 await assert.rejects(service.edit('b',B,{notes:'cross owner'}),e=>e.status===404);
 await service.remove('b',B);assert.equal((await service.list('a',1)).total,2);
 assert.deepEqual(await service.contains('b',{jobIds:[A,B]}),{jobIds:[A]});
 await service.remove('a',A);assert.equal((await service.list('a',1)).total,1);assert.equal((await service.list('b',1)).total,1);
});
test('live status changes hide unsafe and stale application links, notes preserved',async()=>{
 const {service,jobs,source}=fixture();
 await service.save('a',A);
 source.lastSuccessAt=new Date(Date.now()-37*3600000);
 assert.equal((await service.list('a',1)).items[0].status,'STALE');
 assert.equal((await service.list('a',1)).items[0].applyUrl,null);
 await assert.rejects(service.save('a',B),e=>e.status===409);
 source.lastSuccessAt=new Date();jobs[0].status='CLOSED';
 assert.equal((await service.list('a',1)).items[0].status,'CLOSED');
 jobs[0].status='ACTIVE';jobs[0].applyUrl='https://jobs.lever.co/other/'+A;
 assert.equal((await service.list('a',1)).items[0].status,'NO_LONGER_AVAILABLE');
 jobs.splice(0,1);
 assert.equal((await service.list('a',1)).items[0].title,'Intern 0');
 assert.equal((await service.list('a',1)).items[0].status,'NO_LONGER_AVAILABLE');
});
test('validates note, calendar date, job IDs and source mismatches',async()=>{
 const {service,source,jobs,now}=fixture();
 assert.throws(()=>metadata({notes:'x'.repeat(501)}),e=>e.status===400);
 assert.throws(()=>metadata({notes:'x',userId:'other'}),e=>e.status===400);
 assert.throws(()=>metadata({followUpDate:'2026-02-31'}),e=>e.status===400);
 assert.throws(()=>metadata({followUpDate:'2099-01-01'}),e=>e.status===400);
 assert.deepEqual(metadata({followUpDate:null,notes:''}),{followUpDate:null,notes:''});
 assert.equal(statusFor({...jobs[0],applyUrl:'https://evil.example/redirect'},source,now),'NO_LONGER_AVAILABLE');
 assert.equal(statusFor(jobs[0],{...source,companyId:'other'},now),'NO_LONGER_AVAILABLE');
 await assert.rejects(service.save('a','not-a-uuid'),e=>e.status===400);
 await assert.rejects(service.contains('a',{jobIds:Array(51).fill(A)}),e=>e.status===400);
});
test('real Nest route registration rejects non-candidates and never trusts body owner',async()=>{
 const {service}=fixture();const module=await Test.createTestingModule({controllers:[SavedJobsController],providers:[{provide:SavedJobsService,useValue:service}]}).overrideGuard(JwtAuthGuard).useValue({canActivate(ctx){const r=ctx.switchToHttp().getRequest(),role=r.get('x-role');if(!role)throw new UnauthorizedException();r.user={id:r.get('x-owner')||'a',role};return true;}}).compile();
 const app=module.createNestApplication();app.setGlobalPrefix('api/v1');await app.init();const base='/api/v1/saved-jobs';
 try{
  await request(app.getHttpServer()).get(base).expect(401);
  await request(app.getHttpServer()).get(base).set('x-role','ADMIN').expect(403);
  await request(app.getHttpServer()).post(base+'/'+A).set('x-role','USER').send({userId:'other'}).expect(201);
  await request(app.getHttpServer()).get(base).set('x-role','USER').set('x-owner','other').expect(200).expect(r=>assert.equal(r.body.total,0));
  await request(app.getHttpServer()).patch(base+'/'+A).set('x-role','USER').set('x-owner','other').send({notes:'cross owner'}).expect(404);
  await request(app.getHttpServer()).get(base).set('x-role','USER').expect(200).expect(r=>assert.equal(r.body.total,1));
 }finally{await app.close();}
});
