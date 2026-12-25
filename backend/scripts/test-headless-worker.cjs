'use strict';
// Real OS worker process; no frontend, Nest HTTP server or user session.
// All applicants, employer postings and provider receipts are synthetic.
const assert=require('node:assert/strict'),http=require('node:http'),net=require('node:net'),path=require('node:path'),{spawn}=require('node:child_process'),{randomUUID}=require('node:crypto');
const mongoose=require('mongoose'),{PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg');
const {AgentService}=require('../dist/src/agent/agent.module.js');
const {HeadlessWorker}=require('../dist/src/agent/headless-worker.js');
const {COLLECTION,ID}=require('../dist/src/agent/headless-worker.js');
const {JwtService}=require('@nestjs/jwt');
const mongo=process.env.WORKFLOW_TEST_MONGO_URI,sql=process.env.DATABASE_URL;
if(process.env.APPLYONE_CONTROLLED_WORKFLOW_TEST!=='true'||mongo!=='mongodb://127.0.0.1:27018'||sql!=='postgresql://postgres@127.0.0.1:55432/postgres?connection_limit=1')throw Error('Dedicated isolated Mongo/SQL fixture required.');
const url=mongo+'/headless_fixture_'+randomUUID().replaceAll('-','');
const p=new PrismaClient({adapter:new PrismaPg({connectionString:sql,max:1})});
const keys=JSON.stringify({headless_controlled_a:'fixture-only-key',headless_controlled_b:'fixture-only-key'});
const titles={201:'Engineering Intern Alpha',202:'Engineering Intern Beta',203:'Engineering Intern Gamma'},calls=[];
const rx=http.createServer(async(req,res)=>{
 const id=Number(req.url.match(/\/jobs\/(\d+)/)?.[1]);assert.ok(titles[id]);res.setHeader('content-type','application/json');
 if(req.method==='GET')return res.end(JSON.stringify({id,title:titles[id],questions:[]}));
 if(req.method!=='POST'){res.writeHead(405);return res.end();}
 let raw='';for await(const chunk of req)raw+=chunk.toString();
 const email=raw.match(/headless-fixture-[123]@example\.test/)?.[0];assert.ok(email);assert.equal(req.headers.authorization,'Basic '+Buffer.from('fixture-only-key:').toString('base64'));calls.push({id,email});
 if(id===203&&email==='headless-fixture-2@example.test'){setTimeout(()=>{if(!res.destroyed)res.end(JSON.stringify({id:'late-fixture'}))},350);return;}
 res.end(JSON.stringify({id:'headless_receipt_'+email[17]+'_'+id}));
});
const runChild=(live,arg='--once')=>new Promise((resolve,reject)=>{
 const cmd=[...(live?['--require',path.resolve(__dirname,'headless-worker-fixture-transport.cjs')]:[]),path.resolve(__dirname,'../dist/src/agent-worker.js'),arg];
 const child=spawn(process.execPath,cmd,{env:{...process.env,MONGODB_URI:url,DATABASE_URL:sql,LOCAL_ONLY:'true',OPERATIONAL_SHEETS_ENABLED:'false',DRIVE_ARCHIVE_SHEETS_ENABLED:'false',APPLYONE_AUTOMATION_MODE:'external',AGENT_ALLOW_LIVE_SUBMISSIONS:live?'true':'false',AGENT_ALLOW_BACKGROUND_SUBMISSIONS:live?'true':'false',GREENHOUSE_AUTHORIZED_BOARDS:keys,HEADLESS_TEST_RECEIVER_PORT:String(rx.address().port)},stdio:['ignore','pipe','pipe']});
 let out='',err='';child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>err+=d);
 const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('Headless worker timed out'));},40000);
 child.on('error',e=>{clearTimeout(timer);reject(e)});child.on('exit',code=>{clearTimeout(timer);if(code!==0)reject(Error('Worker exit '+code+' '+out.slice(-1000)+' '+err.slice(-600)));else resolve(out);});
});
const apiAbsent=()=>new Promise((resolve,reject)=>{const s=net.connect(3003,'127.0.0.1');s.once('connect',()=>{s.destroy();reject(Error('HTTP API must not be running during the headless test'))});s.once('error',()=>resolve());});
process.env.AGENT_ALLOW_LIVE_SUBMISSIONS='true';process.env.GREENHOUSE_AUTHORIZED_BOARDS=keys;
(async()=>{
 await apiAbsent();await new Promise(r=>rx.listen(0,'127.0.0.1',r));const cn=await mongoose.createConnection(url).asPromise();
 const companyIds=[],sourceIds=[];
 try{
  // Actual Mongo cycle-lock CAS and stale worker fencing (only synthetic lease).
  let enter,release;const entered=new Promise(r=>enter=r),gate=new Promise(r=>release=r);
  const dryDeps={agent:{tick:async()=>({status:'SUCCESS'})},sheets:{reconcile:async()=>({status:'DISABLED'})}};
  const stale=new HeadlessWorker(cn,{...dryDeps,imports:{runDueSources:async()=>{enter();await gate;return {status:'SUCCESS'}}}});
  const competing=new HeadlessWorker(cn,{...dryDeps,imports:{runDueSources:async()=>({status:'SUCCESS'})}});
  const running=stale.cycle();await entered;assert.equal((await competing.cycle()).state,'BUSY');
  await cn.collection(COLLECTION).updateOne({_id:ID},{$set:{expiresAt:new Date(Date.now()-1000)}});
  assert.equal((await competing.cycle()).state,'COMPLETED');release();assert.equal((await running).state,'LEASE_LOST');assert.equal((await competing.status()).state,'COMPLETED');
  await cn.collection(COLLECTION).deleteOne({_id:ID});
  console.log('PASS actual Mongo independent cycle lease: busy worker skipped, expired stale token fenced from newer completion.');
  await p.$connect();const now=new Date(),future=new Date(Date.now()+3600000);
  for(const name of ['A','B']){
   const c=await p.company.create({data:{name:'Headless synthetic Company '+name,industry:'Technology'}});companyIds.push(c.id);
   const src=await p.jobImportSource.create({data:{companyId:c.id,provider:'GREENHOUSE',boardUrl:'https://job-boards.greenhouse.io/headless_controlled_'+name.toLowerCase(),lastSuccessAt:now,lastRunAt:now,nextRunAt:future,isActive:true}});sourceIds.push(src.id);
  }
  const jobs=[];
  for(const id of [201,202,203]){
   const i=id===203?1:0,board='headless_controlled_'+(i?'b':'a');
   jobs.push(await p.job.create({data:{companyId:companyIds[i],title:titles[id],description:'Controlled employer fixture: Build React and JavaScript. Verified synthetic eligibility.',location:'India',remoteMode:'REMOTE',employmentType:'INTERNSHIP',sourceName:'GREENHOUSE',applyUrl:'https://job-boards.greenhouse.io/'+board+'/jobs/'+id,sourceUrl:'https://job-boards.greenhouse.io/'+board+'/jobs/'+id,status:'ACTIVE',expiresAt:future,importSourceId:sourceIds[i],skills:['React','JavaScript']}}));
  }
  const svc=new AgentService(cn,p,{loadCurrentProfile:async()=>null});await svc.onModuleInit();
  for(const job of jobs)await svc.recordVerifiedEligibility(job.id,{confirmed:true,evidence:job.description,criteria:{allEligibilityCriteriaStructured:true,minimumExperienceYears:0,allowedAccountTypes:['STUDENT'],visaSponsorshipAvailable:false,salaryPeriod:'MONTHLY',salaryCurrency:'INR',salaryMax:1000,allowedWorkAuthorizations:['Fixture authorized'],educationRequired:false}},'fixture-admin');
  await cn.collection('plans').insertOne({id:'headless-plan',slug:'professional',status:'ACTIVE',currency:'INR',monthlyPrice:299});
  const ids=['headless-user-1','headless-user-2','headless-user-3'];
  for(let i=0;i<ids.length;i++){
   const id=ids[i],n=i+1,sid='headless-sub-'+n;await cn.collection('users').insertOne({_id:id,role:'USER',isActive:true,fullName:'Fixture Candidate',email:'headless-fixture-'+n+'@example.test',phone:'0000000000',accountType:'STUDENT',education:'Controlled education',experienceYears:1,workAuthorization:'Fixture authorized',preferences:{minimumSalary:100,salaryCurrency:'INR',visaSponsorshipNeeded:false},skills:['React','JavaScript'],resumes:[{id:'headless-resume-'+n,isDefault:true,status:'ACTIVE',fileName:'fixture.pdf',mimeType:'application/pdf',fileData:Buffer.from('%PDF synthetic fixture')}],dashboardData:{applications:[]}});
   await cn.collection('subscriptions').insertOne({id:sid,userId:id,planId:'headless-plan',status:'ACTIVE',startDate:new Date(Date.now()-60000),expiresAt:future});
   await cn.collection('payments').insertOne({subscriptionId:sid,userId:id,planId:'headless-plan',status:'SUCCESS',testMode:false,currency:'INR',amount:299,paidAt:new Date(Date.now()-60000),verifiedAt:now,razorpayOrderId:'order_Headless'+n,razorpayPaymentId:'pay_Headless'+n});
   await svc.save(id,{enabled:true,consent:true,roles:['Engineering Intern'],skills:['React','JavaScript'],locations:['India'],employmentTypes:['INTERNSHIP'],remoteModes:['REMOTE'],dailyLimit:10});
   if(i<2)await svc.setBackgroundAuthorization(id,{enabled:true,confirmed:true,firstName:'Fixture',lastName:'Candidate',noticeVersion:'basic-greenhouse-v1'});
   await cn.collection('application_agent_accounts').updateOne({userId:id},{$set:{nextRunAt:new Date(Date.now()-1000+n)}});
  }
  await svc.setControl({paused:false,dryRun:false,minimumMatchScore:70},'fixture-admin');
  // A real independent child performs a complete cycle with HTTP API absent.
  await runChild(false);assert.equal(calls.length,0);await apiAbsent();
  for(const id of ids){const a=await svc.get(id);assert.equal(a.pipeline.status,'SUCCESS');assert.equal(a.tasks.length,3);assert.equal(a.workflow.usage.monthlyAttempted,0);}
  const status=await new HeadlessWorker(cn,{}).status();assert.equal(status.state,'COMPLETED');assert.equal(status.phases[1].result.processed,3);assert.equal(status.phases[2].result.status,'DISABLED');
  // New independent worker process resumes database-backed schedule, without a
  // website click or session. Test-only transport intercepts exact official URLs.
  const due=()=>cn.collection('application_agent_accounts').updateMany({},{$set:{nextRunAt:new Date(Date.now()-1000),lastRunAt:new Date(Date.now()-120000)}});
  await due();await runChild(true);await apiAbsent();
  const a=await svc.get(ids[0]),b=await svc.get(ids[1]),c=await svc.get(ids[2]);
  assert.equal(calls.length,4);assert.equal(calls.filter(r=>r.email==='headless-fixture-1@example.test').length,2);assert.equal(calls.filter(r=>r.email==='headless-fixture-2@example.test').length,2);
  for(const id of ids.slice(0,2))assert.equal(calls.filter(r=>r.email.endsWith(id.at(-1)+'@example.test')&&r.id!==203).length,1);
  assert.equal(a.workflow.usage.monthlyVerified,2);assert.equal(b.workflow.usage.monthlyVerified,1);assert.equal(b.tasks.filter(t=>t.state==='UNCERTAIN').length,1);assert.equal(c.workflow.usage.monthlyAttempted,0);
  // Simulate the elapsed expiry of a crashed headless cycle and start a new
  // real process. Per-user company guards and uncertain receipts stay durable.
  await cn.collection(COLLECTION).updateOne({_id:ID},{$set:{state:'RUNNING',token:'abandoned-fixture-token',expiresAt:new Date(Date.now()-1000)}});
  await due();await runChild(true);assert.equal(calls.length,4);
  const resumed=await new HeadlessWorker(cn,{}).status();assert.equal(resumed.state,'COMPLETED');assert.equal(resumed.cycles,3);
  const output=await runChild(false,'--status');assert.equal(JSON.parse(output.trim()).state,'COMPLETED');
  // Only now start actual Nest HTTP API against the same synthetic database.
  // The existing route used by the unchanged dashboard reads durable results.
  await p.$disconnect(); // Give the actual Nest process the bounded fixture SQL connections.
  const secret=randomUUID()+randomUUID(),jwt=new JwtService({secret});
  const api=spawn(process.execPath,[path.resolve(__dirname,'../dist/src/main.js')],{env:{...process.env,MONGODB_URI:url,DATABASE_URL:sql,PORT:'3003',NODE_ENV:'development',LOCAL_ONLY:'true',FRONTEND_URL:'http://127.0.0.1:3000',BACKEND_PUBLIC_URL:'http://127.0.0.1:3003',JWT_SECRET:secret,APPLYONE_AUTOMATION_MODE:'external',AGENT_ALLOW_LIVE_SUBMISSIONS:'false',AGENT_ALLOW_BACKGROUND_SUBMISSIONS:'false',OPERATIONAL_SHEETS_ENABLED:'false',DRIVE_ARCHIVE_SHEETS_ENABLED:'false',ENABLE_NEW_CHECKOUT:'false',LOCAL_GOOGLE_ENABLED:'false',GOOGLE_CLIENT_ID:'',GREENHOUSE_AUTHORIZED_BOARDS:'',REDIS_URL:'',RESEND_API_KEY:'',GROQ_API_KEY:''},stdio:['ignore','ignore','pipe']});
  let errorOutput='';api.stderr.on('data',d=>{errorOutput+=d;});
  try{
   let ready=false;
   for(let i=0;i<30;i++){try{const r=await fetch('http://127.0.0.1:3003/health/ready');if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}
   assert.ok(ready,'API did not reopen: '+errorOutput.slice(0,1000)+' ... '+errorOutput.slice(-500));
   const request=async(id,route)=>{const r=await fetch('http://127.0.0.1:3003/api/v1'+route,{headers:{Authorization:'Bearer '+jwt.sign({sub:id,ver:0},{expiresIn:'2m'})}});return {status:r.status,body:(await r.json()).data}};
   const first=await request(ids[0],'/agent/report'),second=await request(ids[1],'/agent/report'),third=await request(ids[2],'/agent/report');
   assert.equal(first.status,200);assert.equal(first.body.applications.filter(r=>r.status==='SUBMITTED').length,2);assert.ok(first.body.applications.every(r=>r.userId===ids[0]));
   assert.equal(second.body.applications.filter(r=>r.status==='VERIFICATION_REQUIRED').length,1);
   assert.equal(third.body.applications.filter(r=>r.status==='SUBMITTED').length,0);
   assert.equal((await request(ids[0],'/agent/admin/accounts/'+ids[1]+'/report')).status,403);
   console.log('PASS actual reopened Nest HTTP API: unchanged dashboard/report routes show only their own durable headless worker outcomes; cross-candidate admin access rejected.');
  }finally{if(api.exitCode===null){api.kill('SIGTERM');await new Promise(r=>{api.once('exit',r);setTimeout(()=>{api.kill('SIGKILL');r()},5000).unref()});}}
  await apiAbsent();await p.$connect();
  console.log('PASS real headless OS worker WITHOUT HTTP API or browser: 3 synthetic users automatically processed in database order, dry-run no POST, two explicit consented users each apply once per company, nonconsenting user not submitted, verified and uncertain receipts persisted, restart never resends; durable cycle status and recovery verified.');
 }finally{
  await p.job.deleteMany({where:{companyId:{in:companyIds}}});await p.jobImportSource.deleteMany({where:{id:{in:sourceIds}}});await p.company.deleteMany({where:{id:{in:companyIds}}});
  await cn.dropDatabase();await cn.close();await p.$disconnect();
 }
})().catch(e=>{console.error(e.stack||e.message);process.exitCode=1}).finally(()=>{rx.closeAllConnections();rx.close();delete process.env.AGENT_ALLOW_LIVE_SUBMISSIONS;delete process.env.GREENHOUSE_AUTHORIZED_BOARDS;});
