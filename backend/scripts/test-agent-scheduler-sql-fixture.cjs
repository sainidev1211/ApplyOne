'use strict';
// Actual Nest minute cron + real SQL controlled job source; explicitly simulated Mongo CAS store.
// Cloud sandbox prohibits mongod startup. Never use this test as evidence of a genuine Mongo persistence test.
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg');
const {Test}=require('@nestjs/testing'),{ScheduleModule,SchedulerRegistry}=require('@nestjs/schedule');
const {AgentService}=require('../dist/src/agent/agent.module.js'),{summarizeAgentTasks}=require('../dist/src/agent/dashboard-activity.js');
const connectionString=process.env.DATABASE_URL;if(connectionString!=='postgresql://postgres@127.0.0.1:55432/postgres?connection_limit=1')throw Error('Dedicated isolated SQL only');
const p=new PrismaClient({adapter:new PrismaPg({connectionString,max:1})});
const get=(obj,path)=>path.split('.').reduce((o,k)=>o?.[k],obj);
const set=(obj,path,value)=>{const parts=path.split('.');const tail=parts.pop();const dst=parts.reduce((o,k)=>o[k],obj);dst[tail]=structuredClone(value);};
const unset=(obj,path)=>{const parts=path.split('.');const tail=parts.pop();delete parts.reduce((o,k)=>o[k],obj)[tail];};
const matches=(doc,query)=>!!doc&&Object.entries(query).every(([k,v])=>k==='$and'?v.every(q=>matches(doc,q)):k==='$or'?v.some(q=>matches(doc,q)):v&&typeof v==='object'&&'$gt'in v?get(doc,k)>v.$gt:v&&typeof v==='object'&&'$lte'in v?get(doc,k)<=v.$lte:v&&typeof v==='object'&&'$ne'in v?get(doc,k)!==v.$ne:v&&typeof v==='object'&&'$exists'in v?(get(doc,k)!==undefined)===v.$exists:get(doc,k)===v);
const profile={_id:'controlled-owner',isActive:true,role:'USER',fullName:'Controlled Applicant',email:'controlled@example.test',phone:'00000000',resumes:[{id:'r1',fileName:'controlled.pdf',version:1,mimeType:'application/pdf',fileData:Buffer.from('%PDF controlled fixture'),isDefault:true,status:'ACTIVE'}],dashboardData:{applications:[]}};
const account={userId:profile._id,settings:{enabled:true,consent:true,roles:['Engineering'],skills:['React','JavaScript'],locations:['India'],employmentTypes:['INTERNSHIP'],remoteModes:['REMOTE'],dailyLimit:5},tasks:[],day:new Date().toISOString().slice(0,10),count:0,revision:0,nextRunAt:new Date(Date.now()-1000)};
function mutate(update){for(const[k,v]of Object.entries(update.$set||{}))set(account,k,v);for(const[k,v]of Object.entries(update.$unset||{}))unset(account,k);for(const[k,v]of Object.entries(update.$inc||{}))set(account,k,(get(account,k)||0)+v);for(const[k,v]of Object.entries(update.$push||{})){account[k]=[...(account[k]||[]),...(v.$each||[v])].slice(v.$slice||0);}}
const accounts={createIndex:async()=>{},findOne:async(q)=>matches(account,q)?structuredClone(account):null,findOneAndUpdate:async(q,u,opts)=>{if(!matches(account,q))return null;const before=structuredClone(account);mutate(u);return opts?.returnDocument==='before'?before:structuredClone(account);},updateOne:async(q,u)=>{if(!matches(account,q))return{matchedCount:0,modifiedCount:0};mutate(u);return{matchedCount:1,modifiedCount:1};},find(q){const result=matches(account,q)?[{userId:account.userId}]:[];return{sort(){return this},limit(){return this},toArray:async()=>result};}};
const users={findOne:async(q)=>q._id===profile._id?structuredClone(profile):null};
(async()=>{
 await p.$connect();const available=await p.job.count({where:{company:{name:'Controlled Local SQL Test Company'},status:'ACTIVE'}});
 assert.ok(available,'Run test-refresh-sql.cjs first against the same isolated test database');
 const service=new AgentService({collection:name=>name==='application_agent_terminal_history'?{find:()=>({sort(){return this},limit(){return this},toArray:async()=>[]})}:name==='users'?users:accounts},p,{loadCurrentProfile:async()=>null});
 service.workerLease={acquire:async()=>({expiresAt:new Date(Date.now()+600000)}),release:async()=>{}};
 service.getEntitlement=async()=>({allowed:true,reason:"FIXTURE",limits:{dailyMatches:10,monthlyApplications:60}});
 const testing=await Test.createTestingModule({imports:[ScheduleModule.forRoot()],providers:[{provide:AgentService,useValue:service}]}).compile();
 const app=testing.createNestApplication();await app.init();
 try{
   const jobs=app.get(SchedulerRegistry).getCronJobs();assert.ok(jobs.size>=1,'Production minute cron not registered');
   console.log('Actual Nest cron registered; waiting for real minute tick, not invoking service.run manually.');
   const deadline=Date.now()+75000;
   while(account.pipeline?.status!=='SUCCESS'&&Date.now()<deadline)await new Promise(r=>setTimeout(r,500));
   assert.equal(account.pipeline?.status,'SUCCESS','Automatic tick not completed');
   const task=account.tasks.find(t=>t.title==='Engineering Intern');assert.ok(task);assert.equal(task.state,'READY_FOR_REVIEW');
   assert.ok(task.draft?.summary&&task.grounding?.sources.length);assert.ok(account.pipeline.stages.some(s=>s.name==='QUEUE_PERSISTED'));
   assert.equal(account.tasks.filter(t=>t.jobId===task.jobId).length,1);
   // Real service, public Lever form handoff, no external request.
   const packet=await service.formAssist(profile._id,task.key,{firstName:'Controlled',lastName:'Applicant',consent:true});
   assert.equal(packet.state,'HANDOFF_REQUIRED');assert.equal(packet.payload.provider,'LEVER');assert.equal(packet.schema.status,'PAGE_REVIEW_REQUIRED');
   assert.equal(packet.payload.resume.fileName,'controlled.pdf');assert.ok(!JSON.stringify(account).includes('controlled@example.test'));
   const reported=await service.recordManual(profile._id,{jobId:task.jobId,confirmed:true,notes:'Controlled manual report'});
   assert.equal(reported.tasks[0].state,'USER_REPORTED');assert.equal(reported.tasks[0].method,'MANUAL');
   await service.recordManual(profile._id,{jobId:task.jobId,confirmed:true});assert.equal(account.tasks.length,1);
   const metrics=summarizeAgentTasks(account.tasks);assert.equal(metrics.verified,0);assert.equal(metrics.reported,1);assert.equal(metrics.manual,1);
   console.log('PASS actual scheduled minute tick + real SQL retrieval -> RAG -> draft -> queued -> reviewed Lever export -> manual report/dedup. Mongo CAS simulated (not persistent production). No employer network or verified fake receipt.');
 }finally{await app.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>p.$disconnect());
