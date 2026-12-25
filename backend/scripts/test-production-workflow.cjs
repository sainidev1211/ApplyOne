'use strict';
// Real Mongo + PostgreSQL-compatible isolated fixture backend, actual AgentService
// scheduler workflow, actual authorized provider code redirected to loopback.
const assert=require('node:assert/strict'), http=require('node:http');
const {randomUUID}=require('node:crypto'), mongoose=require('mongoose');
const {PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg');
const {AgentService,AgentController}=require('../dist/src/agent/agent.module.js');
const gh=require('../dist/src/agent/greenhouse-submit.js'),{summarizeAgentTasks}=require('../dist/src/agent/dashboard-activity.js');
const mongoURI=process.env.WORKFLOW_TEST_MONGO_URI,sqlURI=process.env.DATABASE_URL;
if(process.env.APPLYONE_CONTROLLED_WORKFLOW_TEST!=='true'||mongoURI!=='mongodb://127.0.0.1:27018'||sqlURI!=='postgresql://postgres@127.0.0.1:55432/postgres?connection_limit=1')throw Error('Dedicated fixture databases on loopback required.');
const p=new PrismaClient({adapter:new PrismaPg({connectionString:sqlURI,max:1})});
const board='controlled_three_user_only', boardB='controlled_three_user_b', titles={101:'Engineering Intern Alpha',102:'Engineering Intern Beta',103:'Engineering Intern Gamma'};
const mockKeys=JSON.stringify({[board]:'fixture-not-real-key',[boardB]:'fixture-not-real-key'});
const previous=gh.submit;let port;const calls=[];
const receiver=http.createServer(async(req,res)=>{
 const id=Number(req.url.match(/jobs\/(\d+)/)?.[1]);assert.ok(titles[id]);res.setHeader('content-type','application/json');
 if(req.method==='GET')return res.end(JSON.stringify({id,title:titles[id],questions:[]}));
 if(req.method!=='POST'){res.writeHead(405);return res.end();}
 let body='';for await(const chunk of req)body+=chunk.toString();const email=body.match(/fixture-[123]@example\.test/)?.[0];
 assert.ok(email);assert.equal(req.headers.authorization,'Basic '+Buffer.from('fixture-not-real-key:').toString('base64'));calls.push({id,email});
 if(email==='fixture-3@example.test'){setTimeout(()=>{if(!res.destroyed)res.end(JSON.stringify({id:'late-fixture'}));},350);return;}
 res.end(JSON.stringify({id:'fixture_receipt_'+email[8]+'_'+id}));
});
gh.submit=(task,candidate,options)=>previous(task,candidate,{...options,config:mockKeys,fetcher:(url,opts)=>{
 assert.match(url,/^https:\/\/boards-api\.greenhouse\.io\/v1\/boards\/controlled_three_user_(?:only|b)\/jobs\/\d+/);
 const endpoint=new URL(url);return fetch('http://127.0.0.1:'+port+'/jobs/'+endpoint.pathname.split('/').at(-1),{...opts,signal:AbortSignal.timeout(opts.method==='POST'&&candidate.email==='fixture-3@example.test'?150:4000)});
}});
process.env.AGENT_ALLOW_LIVE_SUBMISSIONS='true';
process.env.GREENHOUSE_AUTHORIZED_BOARDS=mockKeys;
(async()=>{
 await new Promise(r=>receiver.listen(0,'127.0.0.1',r));port=receiver.address().port;
 const name='applyone_workflow_'+randomUUID().replaceAll('-','');
 const cn=await mongoose.createConnection(mongoURI+'/'+name).asPromise();
 try{
  await p.$connect();
  const companyA=await p.company.create({data:{name:'Controlled workflow Company A',industry:'Test'}}),companyB=await p.company.create({data:{name:'Controlled workflow Company B',industry:'Test'}});
  const now=new Date(),future=new Date(Date.now()+3600000);
  const sourceA=await p.jobImportSource.create({data:{companyId:companyA.id,provider:'GREENHOUSE',boardUrl:'https://job-boards.greenhouse.io/'+board,lastSuccessAt:now,isActive:true}});
  const sourceB=await p.jobImportSource.create({data:{companyId:companyB.id,provider:'GREENHOUSE',boardUrl:'https://job-boards.greenhouse.io/'+boardB,lastSuccessAt:now,isActive:true}});
  const rows=[];
  for(const id of [101,102,103]){
   const isA=id!==103,c=isA?companyA:companyB,s=isA?sourceA:sourceB;
   rows.push(await p.job.create({data:{companyId:c.id,title:titles[id],description:'Responsibilities: Build React and JavaScript software and write tests.',location:'India',remoteMode:'REMOTE',employmentType:'INTERNSHIP',sourceName:'GREENHOUSE',applyUrl:'https://job-boards.greenhouse.io/'+(isA?board:boardB)+'/jobs/'+id,sourceUrl:'https://job-boards.greenhouse.io/'+(isA?board:boardB)+'/jobs/'+id,status:'ACTIVE',expiresAt:future,importSourceId:s.id,skills:['React','JavaScript']}}));
  }
  const ids=['fixture-user-1','fixture-user-2','fixture-user-3'];
  await cn.collection('plans').insertOne({id:'controlled-plan',slug:'professional',status:'ACTIVE',currency:'INR',monthlyPrice:299});
  const service=new AgentService(cn,p,{loadCurrentProfile:async()=>null});await service.onModuleInit();
  for(let i=0;i<ids.length;i++){
   const userId=ids[i],n=i+1,sid='fixture-sub-'+n;
   await cn.collection('users').insertOne({_id:userId,role:'USER',isActive:true,fullName:'Fixture Candidate',email:'fixture-'+n+'@example.test',phone:'0000000000',education:'Controlled education',skills:['React','JavaScript'],resumes:[{id:'resume-'+n,isDefault:true,status:'ACTIVE',fileName:'fixture.pdf',mimeType:'application/pdf',fileData:Buffer.from('%PDF fixture controlled')}],dashboardData:{applications:[]}});
   await cn.collection('subscriptions').insertOne({id:sid,userId,planId:'controlled-plan',status:'ACTIVE',startDate:new Date(Date.now()-60000),expiresAt:future});
   await cn.collection('payments').insertOne({subscriptionId:sid,userId,planId:'controlled-plan',status:'SUCCESS',testMode:false,currency:'INR',amount:299,paidAt:new Date(Date.now()-60000),verifiedAt:new Date(),razorpayOrderId:'order_Fixture'+n,razorpayPaymentId:'pay_Fixture'+n});
   await service.save(userId,{enabled:true,consent:true,roles:['Engineering Intern'],skills:['React','JavaScript'],locations:['India'],employmentTypes:['INTERNSHIP'],remoteModes:['REMOTE'],dailyLimit:10});
   await cn.collection('application_agent_accounts').updateOne({userId},{$set:{nextRunAt:new Date(Date.now()-1000+n)}});
  }
  // Observe execution of the actual backend tick, not a substitute worker.
  let active=0,peak=0;const order=[];const run=service.run.bind(service);
  service.run=async(userId,scheduled)=>{active++;peak=Math.max(peak,active);order.push(userId);try{return await run(userId,scheduled);}finally{active--;}};
  await service.tick();assert.equal(peak,1);assert.equal(new Set(order).size,3);
  const states=await Promise.all(ids.map(x=>service.get(x)));
  for(const s of states){assert.equal(s.pipeline.status,'SUCCESS');assert.equal(s.tasks.length,3);assert.ok(s.tasks.every(t=>t.state==='READY_FOR_REVIEW'&&t.grounding.sources.length>0));assert.equal(s.workflow.usage.monthlyAttempted,0);}
  const key=(s,id)=>s.tasks.find(t=>t.applicationUrl.endsWith('/'+id)).key;
  const confirmed={firstName:'Fixture',lastName:'Candidate',consent:true,liveConfirmed:true};
  const dry=await service.submitTask(ids[0],key(states[0],101),confirmed);assert.equal(dry.runDisposition,'DRY_RUN');assert.equal(calls.length,0);
  await service.setControl({paused:false,dryRun:false,minimumMatchScore:70},'fixture-admin');
  await service.submitTask(ids[0],key(states[0],101),confirmed);
  await assert.rejects(()=>service.submitTask(ids[0],key(states[0],102),confirmed),e=>e.status===409);
  await service.submitTask(ids[1],key(states[1],101),confirmed);
  await service.submitTask(ids[2],key(states[2],101),confirmed);
  await assert.rejects(()=>service.submitTask(ids[2],key(states[2],102),confirmed),e=>e.status===409);
  assert.equal(calls.length,3);assert.equal(new Set(calls.map(c=>c.email)).size,3);
  const restarted=new AgentService(cn,p,{loadCurrentProfile:async()=>null});await restarted.onModuleInit();
  for(let i=0;i<ids.length;i++){const s=await restarted.get(ids[i]);const summary=summarizeAgentTasks(s.tasks);assert.equal(summary.verified,i===2?0:1);assert.equal(summary.uncertain,i===2?1:0);assert.equal(s.workflow.usage.monthlyAttempted,1);assert.equal(s.workflow.usage.monthlyVerified,i===2?0:1);assert.equal(s.workflow.runHistory.length,1);}
  const admin=await restarted.adminOverview();assert.equal(admin.states.VERIFIED_SUBMITTED,2);assert.equal(admin.states.UNCERTAIN,1);
  const controller=new AgentController(restarted);assert.throws(()=>controller.admin({user:{id:ids[0],role:'USER'}}),e=>e.status===403);
  const own=await controller.get({user:{id:ids[0],role:'USER'}});assert.equal(summarizeAgentTasks(own.tasks).verified,1);
  await restarted.setUserPause(ids[0],{paused:true},'fixture-admin');
  assert.equal((await restarted.get(ids[0])).workflow.userPaused,true);
  await assert.rejects(()=>restarted.submitTask(ids[0],key(states[0],103),confirmed),e=>e.status===409);
  assert.equal((await restarted.run(ids[0])).runDisposition,'USER_PAUSE');
  await restarted.setUserPause(ids[0],{paused:false},'fixture-admin');
  assert.equal((await restarted.get(ids[0])).workflow.userPaused,false);
  assert.equal((await restarted.adminAccounts()).length,3);
  await restarted.save(ids[1],{...states[1].settings,enabled:false,consent:false});await assert.rejects(()=>restarted.submitTask(ids[1],key(states[1],103),confirmed),e=>e.status===409);
  assert.equal(calls.length,3);
  const {OperationalSheetsService,CONSENT_VERSION}=require('../dist/src/operational-sheets/operational-sheets.module.js');
  const sheet=new OperationalSheetsService(cn,p);await sheet.onModuleInit();
  sheet.config={enabled:true,spreadsheetId:'controlledWorkbook123',owner:'owner@example.test',account:'fixture@controlled.iam.gserviceaccount.com',privateKey:'fixture-not-real-key'};
  let captured,writes=0,failOnce=false;
  // Controlled Sheets transport boundary only; real DB projection, consent and
  // durable outbox/reconciliation code are exercised unchanged.
  sheet.client={replace:async(snapshot,check)=>{assert.equal(await check(),true);if(failOnce){failOnce=false;throw Error('Controlled temporary failure');}captured=structuredClone(snapshot);writes++;}};
  for(const id of ids)await sheet.consent(id,{enabled:true,noticeVersion:CONSENT_VERSION});
  assert.equal((await sheet.reconcile()).status,'SYNCED');
  assert.equal(captured.rows.USERS.length,4);assert.equal(captured.rows.JOB_DISCOVERY.length,4);
  const results=captured.rows.JOB_APPLICATIONS.slice(1);
  for(const id of ids){const rows=results.filter(r=>r[1]===id);assert.equal(rows.length,3);const expected=id===ids[2]?'VERIFICATION_REQUIRED':'SUBMITTED';assert.equal(rows.filter(r=>r[11]===expected).length,1);}
  const originalKeys=results.map(r=>r[0]);assert.equal(new Set(originalKeys).size,9);
  failOnce=true;await sheet.markDirty();assert.equal((await sheet.reconcile()).status,'RETRY_PENDING');
  assert.equal((await sheet.adminStatus()).consecutiveFailures,1);
  await sheet.markDirty();assert.equal((await sheet.reconcile()).status,'SYNCED');assert.deepEqual(captured.rows.JOB_APPLICATIONS.slice(1).map(r=>r[0]),originalKeys);
  await sheet.consent(ids[2],{enabled:false});assert.equal((await sheet.reconcile()).status,'SYNCED');
  assert.equal(captured.rows.USERS.slice(1).some(r=>r[0]===ids[2]),false);
  assert.equal(captured.rows.JOB_APPLICATIONS.slice(1).some(r=>r[1]===ids[2]),false);
  assert.equal(captured.rows.JOB_DISCOVERY.length,4);assert.equal(writes,3);
  console.log('PASS actual Mongo + SQL -> private six-tab Sheets projection at controlled write boundary: per-user verified / uncertain statuses, 9 distinct application keys, idempotent reconciliation, durable failure retry, consent withdrawal removes user rows. No Google network.');
  console.log('PASS actual Mongo + PostgreSQL wire SQL + AgentService scheduler with 3 synthetic users: sequential peak 1, 3 grounded drafts each, dry-run no POST, user1 duplicate company blocked, user2 same employer independently verified, user3 timeout uncertain persists, distinct actual quota/dashboard/admin counts 2 verified/1 uncertain, consent withdrawal blocks. Controlled receiver only.');
  // Separate explicit background scope test after the original 3-user results.
  // Only controlled Company B is evidence-complete. Company A stays review-only.
  const u=ids[0],jobB=rows[2],core=require('../dist/src/agent/agent-core.js');
  await cn.collection('users').updateOne({_id:u},{$set:{accountType:'STUDENT',experienceYears:1,workAuthorization:'Fixture authorized',preferences:{minimumSalary:100,salaryCurrency:'INR',visaSponsorshipNeeded:false}}});
  await restarted.recordVerifiedEligibility(jobB.id,{confirmed:true,evidence:jobB.description,criteria:{minimumExperienceYears:0,allowedAccountTypes:['STUDENT'],visaSponsorshipAvailable:false,salaryPeriod:'MONTHLY',salaryCurrency:'INR',salaryMax:1000,allowedWorkAuthorizations:['Fixture authorized'],educationRequired:false,allEligibilityCriteriaStructured:true}},'fixture-admin');
  await assert.rejects(()=>restarted.setBackgroundAuthorization(u,{enabled:true,firstName:'Fixture',lastName:'Candidate',noticeVersion:'basic-greenhouse-v1'}),e=>e.status===400);
  const consent={enabled:true,confirmed:true,firstName:'Fixture',lastName:'Candidate',noticeVersion:'basic-greenhouse-v1'};
  await restarted.setBackgroundAuthorization(u,consent);
  await restarted.updateTask(u,key(states[0],103),{action:'refresh'});
  await cn.collection('application_agent_accounts').updateOne({userId:u},{$set:{nextRunAt:new Date(Date.now()-1000),lastRunAt:new Date(Date.now()-120000)}});
  // Separate server gate off: exact candidate consent alone cannot send.
  await restarted.run(u);assert.equal(calls.length,3);
  let a=await restarted.get(u);assert.equal(a.tasks.find(t=>t.key===key(states[0],103)).backgroundEligible,true);
  // Consent bound to earlier profile bytes: mutate phone, enabling server must still not send.
  process.env.AGENT_ALLOW_BACKGROUND_SUBMISSIONS='true';
  await cn.collection('users').updateOne({_id:u},{$set:{phone:'0000000001'}});
  await restarted.updateTask(u,key(states[0],103),{action:'refresh'});
  await cn.collection('application_agent_accounts').updateOne({userId:u},{$set:{nextRunAt:new Date(Date.now()-1000),lastRunAt:new Date(Date.now()-120000)}});
  await restarted.run(u);assert.equal(calls.length,3);
  await restarted.setBackgroundAuthorization(u,consent);
  await cn.collection('application_agent_accounts').updateOne({userId:u},{$set:{nextRunAt:new Date(Date.now()-1000),lastRunAt:new Date(Date.now()-120000)}});
  const automated=await restarted.run(u,true);assert.equal(calls.length,4);assert.equal(calls.at(-1).id,103);
  assert.equal(automated.tasks.find(t=>t.key===key(states[0],103)).state,'VERIFIED_SUBMITTED');
  assert.equal(automated.workflow.usage.monthlyVerified,2);
  const report=await restarted.accountReport(u);assert.equal(report.applications.filter(r=>r.status==='SUBMITTED').length,2);
  assert.ok(report.applications.every(r=>r.userId===u));
  assert.throws(()=>controller.adminReport({user:{role:'USER',id:ids[1]}},u),e=>e.status===403);
  await restarted.setBackgroundAuthorization(u,{enabled:false});assert.equal((await restarted.get(u)).backgroundAuthorization.enabled,false);
  // Actual copy-before-CAS archival from Mongo; simulate interrupted copy as
  // duplicate active/archive presence, then retry safely and verify all views.
  const originalAccount=await cn.collection('application_agent_accounts').findOne({userId:u});
  const terminalTask=originalAccount.tasks.find(t=>t.state==='VERIFIED_SUBMITTED');
  await cn.collection('application_agent_terminal_history').insertOne({_id:u+':'+terminalTask.key,userId:u,task:terminalTask,archivedAt:new Date()});
  assert.equal((await restarted.accountReport(u)).applications.filter(r=>r.status==='SUBMITTED').length,2);
  assert.equal(await restarted.taskArchive.move(u,{threshold:1}),2);
  const activeAccount=await cn.collection('application_agent_accounts').findOne({userId:u});
  assert.equal(activeAccount.tasks.filter(t=>t.state==='VERIFIED_SUBMITTED').length,0);
  const afterArchive=await restarted.get(u);assert.equal(afterArchive.tasks.filter(t=>t.state==='VERIFIED_SUBMITTED').length,2);
  assert.equal((await restarted.adminOverview()).states.VERIFIED_SUBMITTED,3);
  assert.equal((await restarted.accountReport(u)).applications.filter(r=>r.status==='SUBMITTED').length,2);
  assert.equal((await restarted.adminAccounts()).find(a=>a.userId===u).verified,2);
  await sheet.markDirty();assert.equal((await sheet.reconcile()).status,'SYNCED');
  assert.equal(captured.rows.JOB_APPLICATIONS.filter(r=>r[1]===u&&r[11]==='SUBMITTED').length,2);
  await assert.rejects(()=>restarted.recordManual(u,{confirmed:true,jobId:jobB.id,company:jobB.companyId,title:jobB.title,appliedAt:new Date().toISOString()}),e=>e.status===409||e.status===400);
  console.log('PASS actual Mongo terminal application history archival: interrupted duplicate copy merges once, active capacity freed without deleting ledger/claims, candidate/admin/Sheets exact verified counts preserved.');

  delete process.env.AGENT_ALLOW_BACKGROUND_SUBMISSIONS;
  console.log('PASS actual background consent, shared worker, controlled evidence-complete employer API: server gate off no send; changed profile invalidates consent; renewed scope sends only eligible Company B once, verified report and quota match; withdrawal effective. No external employer call.');

 }finally{await cn.dropDatabase();await cn.close();await p.$disconnect();}
})().catch(e=>{console.error(e.stack||e.message);process.exitCode=1;}).finally(()=>{gh.submit=previous;delete process.env.GREENHOUSE_AUTHORIZED_BOARDS;delete process.env.AGENT_ALLOW_LIVE_SUBMISSIONS;delete process.env.AGENT_ALLOW_BACKGROUND_SUBMISSIONS;receiver.closeAllConnections();receiver.close();});
