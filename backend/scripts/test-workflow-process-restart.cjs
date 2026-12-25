'use strict';
// Actual child process termination against exclusively fresh isolated Mongo and SQL.
// Provider code redirected to loopback controlled receiver; never real employer.
const assert=require('node:assert/strict'), {randomUUID}=require('node:crypto'), {fork}=require('node:child_process'), http=require('node:http');
const mongoose=require('mongoose'),{PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg');
const {AgentService}=require('../dist/src/agent/agent.module.js'),gh=require('../dist/src/agent/greenhouse-submit.js');
const mongoURI=process.env.WORKFLOW_TEST_MONGO_URI,sqlURI=process.env.DATABASE_URL;
if(process.env.APPLYONE_CONTROLLED_WORKFLOW_TEST!=='true'||mongoURI!=='mongodb://127.0.0.1:27018'||sqlURI!=='postgresql://postgres@127.0.0.1:55432/postgres?connection_limit=1')throw Error('Dedicated fixture databases on loopback required.');
const p=new PrismaClient({adapter:new PrismaPg({connectionString:sqlURI,max:1})});
const keyConfig=JSON.stringify({controlled_crash_a:'fixture-key',controlled_crash_b:'fixture-key'});
const roles={901:'Crash Recovery Engineering Intern Alpha',902:'Crash Recovery Engineering Intern Beta'};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const auth={firstName:'Crash',lastName:'Candidate',consent:true,liveConfirmed:true};
async function childMain(mode,dbName,userId,key,port){
 const cn=await mongoose.createConnection(mongoURI+'/'+dbName).asPromise();
 try{
  const service=new AgentService(cn,p,{loadCurrentProfile:async()=>null});await service.onModuleInit();
  if(mode==='prepare'){
   // Stop the process after the true persisted lease and before job lookup finishes.
   service.prisma={jobImportSource:{findMany:async()=>{process.send?.({phase:'LEASE_HELD'});return new Promise(()=>{});}}};
   await service.run(userId);return;
  }
  process.env.AGENT_ALLOW_LIVE_SUBMISSIONS='true';process.env.GREENHOUSE_AUTHORIZED_BOARDS=keyConfig;
  const original=gh.submit;
  gh.submit=(task,candidate,options)=>original(task,candidate,{...options,config:keyConfig,fetcher:(url,opts)=>{
   assert.match(url,/^https:\/\/boards-api\.greenhouse\.io\/v1\/boards\/controlled_crash_[ab]\/jobs\/\d+/);
   const id=new URL(url).pathname.split('/').at(-1);
   return fetch('http://127.0.0.1:'+port+'/jobs/'+id,{...opts,signal:AbortSignal.timeout(10000)});
  }});
  if(mode==='receipt'){
   // Block only final account projection; by this point actual provider
   // response and ledger transition succeeded. Parent kills before projection.
   const update=service.accounts.updateOne.bind(service.accounts);
   service.accounts.updateOne=async(filter,mutation,options)=>{
    if(Object.values(mutation?.$set||{}).includes('VERIFIED_SUBMITTED')){
      process.send?.({phase:'RECEIPT_COMMITTED'});return new Promise(()=>{});
    }
    return update(filter,mutation,options);
   };
  }
  await service.submitTask(userId,key,auth);
 }finally{await cn.close();await p.$disconnect();}
}
function child(mode,db,user,key,port){
 const cp=fork(__filename,['child',mode,db,user,key||'',String(port||0)],{env:process.env,stdio:['ignore','ignore','pipe','ipc']});
 let error='';cp.stderr.on('data',b=>error+=String(b));
 const onPhase=expected=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Child phase timeout: '+mode+' '+error.slice(0,500))),15000);
  cp.on('message',m=>{if(m?.phase===expected){clearTimeout(timer);resolve();}});
  cp.once('exit',(code,signal)=>{clearTimeout(timer);reject(Error('Child ended before phase: '+mode+' '+code+' '+signal+' '+error.slice(0,500)));});
 });
 const kill=()=>new Promise(resolve=>{if(cp.exitCode!=null||cp.signalCode!=null)return resolve();cp.once('exit',resolve);cp.kill('SIGKILL');});
 return {cp,onPhase,kill};
}
async function main(){
 const dbName='applyone_crash_'+randomUUID().replaceAll('-',''),cn=await mongoose.createConnection(mongoURI+'/'+dbName).asPromise(),userId='crash-user';
 const calls=[];let received901;const on901=new Promise(r=>received901=r);let receiver;
 try{
  receiver=http.createServer(async(req,res)=>{
   try{const id=Number(req.url.match(/jobs\/(\d+)/)?.[1]);assert.ok(roles[id]);res.setHeader('content-type','application/json');
    if(req.method==='GET')return res.end(JSON.stringify({id,title:roles[id],questions:[]}));
    if(req.method!=='POST'){res.writeHead(405);return res.end();}
    let body='';for await(const chunk of req)body+=chunk.toString();assert.match(body,/crash@example.test/);calls.push(id);
    if(id===901){received901();await wait(1500);if(!res.destroyed)res.end(JSON.stringify({id:'late_fixture_901'}));return;}
    return res.end(JSON.stringify({id:'verified_fixture_902'}));
   }catch(e){res.writeHead(500);res.end();}
  });
  await new Promise(r=>receiver.listen(0,'127.0.0.1',r));const port=receiver.address().port;
  await p.$connect();const future=new Date(Date.now()+3600000),now=new Date(),jobs=[];
  for(const id of [901,902]){const board=id===901?'controlled_crash_a':'controlled_crash_b';const company=await p.company.create({data:{name:'Controlled process-crash company '+id,industry:'Fixture'}});const source=await p.jobImportSource.create({data:{companyId:company.id,provider:'GREENHOUSE',boardUrl:'https://job-boards.greenhouse.io/'+board,lastSuccessAt:now,isActive:true}});
   jobs.push(await p.job.create({data:{companyId:company.id,title:roles[id],description:'Responsibilities: Build React and JavaScript software. Write tests.',location:'India',remoteMode:'REMOTE',employmentType:'INTERNSHIP',sourceName:'GREENHOUSE',applyUrl:'https://job-boards.greenhouse.io/'+board+'/jobs/'+id,sourceUrl:'https://job-boards.greenhouse.io/'+board+'/jobs/'+id,status:'ACTIVE',expiresAt:future,importSourceId:source.id,skills:['React','JavaScript']}}));}
  await cn.collection('plans').insertOne({id:'crash-plan',slug:'professional',status:'ACTIVE',currency:'INR',monthlyPrice:299});
  await cn.collection('users').insertOne({_id:userId,role:'USER',isActive:true,fullName:'Crash Candidate',email:'crash@example.test',phone:'0000000000',skills:['React','JavaScript'],resumes:[{id:'crash-resume',isDefault:true,status:'ACTIVE',version:1,fileName:'fixture.pdf',mimeType:'application/pdf',fileData:Buffer.from('%PDF fixture controlled')}],dashboardData:{applications:[]}});
  await cn.collection('subscriptions').insertOne({id:'crash-sub',userId,planId:'crash-plan',status:'ACTIVE',startDate:new Date(Date.now()-60000),expiresAt:future});
  await cn.collection('payments').insertOne({subscriptionId:'crash-sub',userId,planId:'crash-plan',status:'SUCCESS',testMode:false,currency:'INR',amount:299,paidAt:new Date(Date.now()-60000),verifiedAt:new Date(),razorpayOrderId:'order_CrashFixture',razorpayPaymentId:'pay_CrashFixture'});
  process.env.AGENT_ALLOW_LIVE_SUBMISSIONS='true';process.env.GREENHOUSE_AUTHORIZED_BOARDS=keyConfig;
  const svc=new AgentService(cn,p,{loadCurrentProfile:async()=>null});await svc.onModuleInit();
  await svc.save(userId,{enabled:true,consent:true,roles:['Crash Recovery Engineering Intern'],skills:['React','JavaScript'],locations:['India'],employmentTypes:['INTERNSHIP'],remoteModes:['REMOTE'],dailyLimit:10});
  await svc.setControl({paused:false,dryRun:false},'fixture-admin');
  const prep=child('prepare',dbName,userId,null,port);
  try{await prep.onPhase('LEASE_HELD');const persisted=await cn.collection('application_agent_accounts').findOne({userId});assert.equal(persisted.pipeline.status,'RUNNING');assert.ok(persisted.lease&&persisted.leaseUntil>new Date());assert.equal(persisted.tasks.length,0);}
  finally{await prep.kill();}
  // Accelerate only fixture lease/cooldown timestamps; no actual 10-minute wait.
  await cn.collection('application_agent_accounts').updateOne({userId},{$set:{leaseUntil:new Date(Date.now()-1000),lastRunAt:new Date(Date.now()-120000),nextRunAt:new Date(Date.now()-1000)}});
  await cn.collection('application_agent_workers').updateOne({_id:'sequential-preparation'},{$set:{expiresAt:new Date(Date.now()-1000)}});
  const restarted=new AgentService(cn,p,{loadCurrentProfile:async()=>null});await restarted.onModuleInit();
  let prepared=await restarted.run(userId);assert.equal(prepared.pipeline.status,'SUCCESS');assert.equal(prepared.scheduler.recoveredRuns,1);assert.equal(prepared.tasks.length,2);assert.ok(prepared.workflow.runHistory.some(x=>x.status==='SUPERSEDED'));assert.equal(calls.length,0);
  const k=id=>prepared.tasks.find(t=>t.applicationUrl.endsWith('/'+id)).key;
  const originalFingerprints=prepared.tasks.map(t=>[t.key,t.jobFingerprint,t.profileFingerprint]);
  await p.job.update({where:{id:jobs[0].id},data:{description:'Responsibilities: Build React and JavaScript software. Write tests. Updated role requirement: document production workflows.'}});
  await assert.rejects(()=>restarted.submitTask(userId,k(901),auth),e=>e.status===409);
  assert.equal((await restarted.get(userId)).tasks.find(t=>t.key===k(901)).state,'NEEDS_ATTENTION');
  await cn.collection('users').updateOne({_id:userId,'resumes.id':'crash-resume'},{$set:{'resumes.$.version':2,'resumes.$.fileData':Buffer.from('%PDF controlled changed resume v2')}});
  await assert.rejects(()=>restarted.submitTask(userId,k(902),auth),e=>e.status===409);
  assert.equal((await restarted.get(userId)).tasks.find(t=>t.key===k(902)).state,'NEEDS_ATTENTION');
  assert.equal(calls.length,0);
  await restarted.updateTask(userId,k(901),{action:'retry'});
  await restarted.updateTask(userId,k(902),{action:'retry'});
  await cn.collection('application_agent_accounts').updateOne({userId},{$set:{lastRunAt:new Date(Date.now()-120000),nextRunAt:new Date(Date.now()-1000)}});
  prepared=await restarted.run(userId);assert.equal(prepared.pipeline.status,'SUCCESS');
  assert.equal(prepared.tasks.filter(t=>t.state==='READY_FOR_REVIEW').length,2);
  for(const t of prepared.tasks){const old=originalFingerprints.find(o=>o[0]===t.key);assert.notEqual(t.profileFingerprint,old[2]);if(t.applicationUrl.endsWith('/901'))assert.notEqual(t.jobFingerprint,old[1]);}
  console.log('PASS actual current job/resume modifications invalidate old prepared drafts, no POST; fresh preparation records updated evidence.');
  // Hold a real run at public job-source lookup, then admin-pause the account
  // before its queue commit. It must not publish stale prepared work.
  let queried,releaseQuery;const entered=new Promise(r=>queried=r),gate=new Promise(r=>releaseQuery=r);
  const raceService=new AgentService(cn,{jobImportSource:{findMany:async arg=>{queried();await gate;return p.jobImportSource.findMany(arg);}},job:p.job},{loadCurrentProfile:async()=>null});
  await raceService.onModuleInit();await cn.collection('application_agent_accounts').updateOne({userId},{$set:{lastRunAt:new Date(Date.now()-120000),nextRunAt:new Date(Date.now()-1000)}});
  const racing=raceService.run(userId);await entered;await restarted.setUserPause(userId,{paused:true},'fixture-admin');releaseQuery();const halted=await racing;
  assert.equal(halted.pipeline.status,'SUPERSEDED');assert.equal(halted.workflow.userPaused,true);assert.equal(halted.tasks.length,2);assert.equal(calls.length,0);
  await restarted.setUserPause(userId,{paused:false},'fixture-admin');
  // Do the equivalent for global pause, which is rechecked by paid checkpoint.
  let globalEntered,releaseGlobal;const eg=new Promise(r=>globalEntered=r),gg=new Promise(r=>releaseGlobal=r);
  const globalRace=new AgentService(cn,{jobImportSource:{findMany:async arg=>{globalEntered();await gg;return p.jobImportSource.findMany(arg);}},job:p.job},{loadCurrentProfile:async()=>null});
  await globalRace.onModuleInit();await cn.collection('application_agent_accounts').updateOne({userId},{$set:{lastRunAt:new Date(Date.now()-120000),nextRunAt:new Date(Date.now()-1000)}});
  const globalRun=globalRace.run(userId);await eg;await restarted.setControl({paused:true,dryRun:false},'fixture-admin');releaseGlobal();const globallyHalted=await globalRun;
  assert.equal(globallyHalted.pipeline.status,'PAUSED');assert.equal(globallyHalted.tasks.length,2);assert.equal(calls.length,0);
  await restarted.setControl({paused:false,dryRun:false},'fixture-admin');
  console.log('PASS real Mongo admin account/global pause while preparation is in progress fences queue publication; no POST.');

  const dispatched=child('dispatch',dbName,userId,k(901),port);
  try{await Promise.race([on901,wait(15000).then(()=>{throw Error('Controlled POST was not observed');})]);assert.deepEqual(calls,[901]);}
  finally{await dispatched.kill();}
  let doc=await cn.collection('application_agent_accounts').findOne({userId});let t=doc.tasks.find(t=>t.key===k(901));assert.equal(t.state,'SUBMITTING');assert.ok(t.reservationId);
  let r=await restarted.ledger.getReservation(userId,t.reservationId);assert.equal(r.state,'DISPATCHING');
  const idx=doc.tasks.findIndex(t=>t.key===k(901));await cn.collection('application_agent_accounts').updateOne({userId,[`tasks.${idx}.key`]:k(901)},{$set:{[`tasks.${idx}.attemptedAt`]:new Date(Date.now()-16*60*1000)}});
  const afterKill=new AgentService(cn,p,{loadCurrentProfile:async()=>null});await afterKill.onModuleInit();
  let state=await afterKill.get(userId);assert.equal(state.tasks.find(t=>t.key===k(901)).state,'UNCERTAIN');assert.equal((await afterKill.ledger.getReservation(userId,t.reservationId)).state,'UNCERTAIN');assert.equal(state.workflow.usage.monthlyAttempted,1);await assert.rejects(()=>afterKill.submitTask(userId,k(901),auth));assert.deepEqual(calls,[901]);
  const receipt=child('receipt',dbName,userId,k(902),port);
  try{await receipt.onPhase('RECEIPT_COMMITTED');doc=await cn.collection('application_agent_accounts').findOne({userId});t=doc.tasks.find(t=>t.key===k(902));assert.equal(t.state,'SUBMITTING');r=await afterKill.ledger.getReservation(userId,t.reservationId);assert.equal(r.state,'VERIFIED_SUBMITTED');assert.equal(r.receipt,'verified_fixture_902');}
  finally{await receipt.kill();}
  const final=new AgentService(cn,p,{loadCurrentProfile:async()=>null});await final.onModuleInit();state=await final.get(userId);
  assert.equal(state.tasks.find(t=>t.key===k(902)).state,'VERIFIED_SUBMITTED');assert.equal(state.tasks.find(t=>t.key===k(902)).receipt,'verified_fixture_902');assert.equal(state.workflow.usage.monthlyAttempted,2);assert.equal(state.workflow.usage.monthlyVerified,1);
  await assert.rejects(()=>final.submitTask(userId,k(902),auth));await wait(1600);assert.deepEqual(calls,[901,902]);
  const {AutomationLedger}=require('../src/agent/automation-ledger.js');let clock=new Date('2026-01-31T18:29:00.000Z');
  const boundary=new AutomationLedger(cn,{clock:()=>clock});await boundary.init();
  const quota={userId:'boundary-user',companyId:'boundary-company',companyName:'Boundary company',jobId:'boundary-job',timezone:'Asia/Kolkata',dailyLimit:1,monthlyLimit:1};
  const first=await boundary.reserve(quota);assert.equal(first.ok,true);
  clock=new Date('2026-01-31T18:31:00.000Z');assert.equal((await boundary.transition({userId:quota.userId,reservationId:first.reservationId,state:'DISPATCHING'})).reason,'RESERVATION_PERIOD_EXPIRED');
  clock=new Date('2026-01-31T18:46:00.000Z');assert.equal((await boundary.recover(quota.userId)).cancelled,1);
  const second=await boundary.reserve(quota);assert.equal(second.ok,true);
  assert.equal((await boundary.transition({userId:quota.userId,reservationId:second.reservationId,state:'DISPATCHING'})).ok,true);
  assert.equal((await boundary.transition({userId:quota.userId,reservationId:second.reservationId,state:'VERIFIED_SUBMITTED',receipt:'fixture_boundary'})).ok,true);
  assert.equal((await boundary.usage(quota.userId,quota)).monthlyAttempted,1);assert.equal((await boundary.usage(quota.userId,quota)).monthlyVerified,1);
  assert.equal((await boundary.reserve({...quota,companyId:'other-company',companyName:'Other company',jobId:'other-job'})).reason,'QUOTA_EXHAUSTED');
  console.log('PASS real Mongo IST day/month crossing: expired pre-dispatch reservation blocked and safely cancelled; fresh period quota enforced and verified counted once.');
  console.log('PASS ACTUAL OS process SIGKILL/restart with Mongo/SQL: abandoned preparation lease recovered once; kill after controlled POST -> UNCERTAIN, never resend; kill after durable provider receipt before dashboard projection -> exact receipt recovered; 2 attempts, 1 verified, 1 uncertain, no duplicate POST.');
 }finally{receiver?.closeAllConnections();receiver?.close();await cn.dropDatabase();await cn.close();await p.$disconnect();delete process.env.AGENT_ALLOW_LIVE_SUBMISSIONS;delete process.env.GREENHOUSE_AUTHORIZED_BOARDS;}
}
if(process.argv[2]==='child')childMain(process.argv[3],process.argv[4],process.argv[5],process.argv[6],Number(process.argv[7])).catch(e=>{console.error(e.stack||e.message);process.exitCode=1;});else main().catch(e=>{console.error(e.stack||e.message);process.exitCode=1;});
