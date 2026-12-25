'use strict';
// Integration-only test using a separate local Mongo database, never the user database.
const assert=require('node:assert/strict'),mongoose=require('mongoose'),{randomUUID}=require('node:crypto');
const {AgentService}=require('../dist/src/agent/agent.module.js');
const core=require('../dist/src/agent/agent-core.js');
const gh=require('../dist/src/agent/greenhouse-submit.js'),{summarizeAgentTasks}=require('../dist/src/agent/dashboard-activity.js');
const http=require('node:http');
const orig=gh.submit;const calls={};let receiverPort;
const fixtureConfig=JSON.stringify({controlled_test_only:'not-a-real-key'});
const receiver=http.createServer(async(req,res)=>{
 const id=Number(req.url.match(/\d+/)?.[0]);
 if(req.method==='GET'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({id,title:'Controlled role '+id,questions:id===11?[{required:true,fields:[{name:'unconfirmed_fact'}]}]:[]}));}
 if(req.method!=='POST'){res.writeHead(405);return res.end();}
 let body='';for await(const chunk of req)body+=chunk.toString();
 assert.equal(req.headers.authorization,'Basic '+Buffer.from('not-a-real-key:').toString('base64'));
 assert.match(req.headers['content-type'],/^multipart\/form-data/);assert.match(body,/controlled@example.test/);assert.match(body,/controlled.pdf/);
 calls[id]=(calls[id]||0)+1;
 if(id===13){setTimeout(()=>{if(!res.destroyed){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({id:'late-controlled-receipt'}));}},350);return;}
 res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({id:'controlled_receipt_12'}));
});
process.env.AGENT_ALLOW_LIVE_SUBMISSIONS='true';
process.env.GREENHOUSE_AUTHORIZED_BOARDS=fixtureConfig;
gh.submit=(task,candidate,options)=>orig(task,candidate,{...options,config:fixtureConfig,fetcher:async(url,opts)=>{
 const id=Number(url.match(/jobs\/(\d+)/)[1]);assert.equal(url.startsWith('https://boards-api.greenhouse.io/v1/boards/controlled_test_only/'),true);
 return fetch('http://127.0.0.1:'+receiverPort+'/jobs/'+id,{...opts,signal:AbortSignal.timeout(opts.method==='POST'&&id===13?150:3000)});
}});
(async()=>{
 await new Promise(resolve=>receiver.listen(0,'127.0.0.1',resolve));receiverPort=receiver.address().port;
 const cn=await mongoose.createConnection('mongodb://127.0.0.1:27018/applyone_agent_isolation_test').asPromise();
 const userId='controlled-'+randomUUID(),now=new Date();
 await cn.collection('plans').updateOne({id:'controlled_fixture_plan'},{$set:{id:'controlled_fixture_plan',slug:'professional',status:'ACTIVE',currency:'INR',monthlyPrice:299}},{upsert:true});
 const sid='fixture-sub-'+userId;
 await cn.collection('subscriptions').insertOne({id:sid,userId,planId:'controlled_fixture_plan',status:'ACTIVE',startDate:new Date(Date.now()-60000),expiresAt:new Date(Date.now()+3600000)});
 await cn.collection('payments').insertOne({subscriptionId:sid,userId,planId:'controlled_fixture_plan',status:'SUCCESS',testMode:false,currency:'INR',amount:299,paidAt:new Date(Date.now()-60000),verifiedAt:new Date(),razorpayOrderId:'order_CONTROLLEDfixture',razorpayPaymentId:'pay_CONTROLLEDfixture'});
 let changedId=null;
 const fixturePrisma={job:{findUnique:async({where})=>{const id=Number(where.id.slice(-2));return {id:where.id,status:'ACTIVE',deletedAt:null,expiresAt:new Date(Date.now()+3600000),sourceName:'GREENHOUSE',description:changedId===id?'Build React components. New eligibility condition.':'Build React components.',location:'India',employmentType:'INTERNSHIP',remoteMode:'REMOTE',applyUrl:'https://job-boards.greenhouse.io/controlled_test_only/jobs/'+id,importSourceId:'fixture-source-'+id,companyId:'fixture-company-'+id,title:'Controlled role '+id,companyId:'fixture-company-'+id,company:{id:'fixture-company-'+id,name:'Controlled test company '+id,isActive:true}};}},jobImportSource:{findUnique:async({where})=>({isActive:true,lastSuccessAt:new Date(),companyId:where.id.replace('source','company'),provider:'GREENHOUSE',boardUrl:'https://job-boards.greenhouse.io/controlled_test_only'})}};
 const service=new AgentService(cn,fixturePrisma,{});await service.onModuleInit();
 const settings={enabled:true,consent:true,dailyLimit:5,roles:['Controlled role'],skills:['React'],locations:[],employmentTypes:['INTERNSHIP'],remoteModes:['REMOTE']};
 const profile={_id:userId,role:'USER',isActive:true,fullName:'Controlled Applicant',email:'controlled@example.test',phone:'000',resumes:[{id:'test-resume',version:1,fileName:'controlled.pdf',mimeType:'application/pdf',fileData:Buffer.from('%PDF controlled test'),isDefault:true,status:'ACTIVE'}]};
 const tasks=await Promise.all([11,12,13,14].map(async id=>{const jobId='3cd5b53a-bc6d-453f-8cd3-2b1bd9ffc0'+id,job=await fixturePrisma.job.findUnique({where:{id:jobId}});
 return {...core.matchJob(job,settings),key:'test-'+id,state:'READY_FOR_REVIEW',resumeId:'test-resume',profileFingerprint:core.profileFingerprint(profile,settings),createdAt:now,updatedAt:now};}));
 await cn.collection('users').insertOne(profile);
 await cn.collection('application_agent_accounts').insertOne({userId,settings,tasks,revision:0});
 const candidate={consent:true,firstName:'Controlled',lastName:'Applicant'};
 changedId=14;
 await assert.rejects(()=>service.submitTask(userId,'test-14',candidate),err=>err.response?.code==='STALE_EVIDENCE');
 assert.equal((await service.get(userId)).tasks.find(x=>x.key==='test-14').state,'NEEDS_ATTENTION');
 assert.equal(calls[14],undefined);
 await service.updateTask(userId,'test-14',{action:'cancel'});
 changedId=null;
 await service.setControl({paused:false,dryRun:true},'fixture-admin');
 const dry=await service.submitTask(userId,'test-12',candidate);
 assert.equal(dry.runDisposition,'DRY_RUN');assert.equal(dry.workflow.usage.dailyAttempted,0);assert.equal(calls[12],undefined);
 await service.setControl({paused:true,dryRun:false},'fixture-admin');
 await assert.rejects(()=>service.submitTask(userId,'test-12',{...candidate,liveConfirmed:true}),/paused/i);
 await service.setControl({paused:false,dryRun:false},'fixture-admin');
 await assert.rejects(()=>service.submitTask(userId,'test-12',candidate),/confirmation/i);
 const body={...candidate,liveConfirmed:true};
 await assert.rejects(()=>service.submitTask(userId,'test-11',{...body,firstName:''}));
 assert.equal((await service.get(userId)).tasks.find(x=>x.key==='test-11').state,'READY_FOR_REVIEW');
 await service.submitTask(userId,'test-11',body);
 assert.equal((await service.get(userId)).tasks.find(x=>x.key==='test-11').state,'HANDOFF_REQUIRED');
 assert.equal(calls[11],undefined);
 const results=await Promise.allSettled([service.submitTask(userId,'test-12',body),service.submitTask(userId,'test-12',body)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(calls[12],1);
 await service.submitTask(userId,'test-13',body);
 assert.equal(calls[13],1);
 await cn.close();
 const reopened=await mongoose.createConnection('mongodb://127.0.0.1:27018/applyone_agent_isolation_test').asPromise();
 const restarted=new AgentService(reopened,fixturePrisma,{});const state=await restarted.get(userId);
 assert.equal(state.tasks.find(x=>x.key==='test-12').state,'VERIFIED_SUBMITTED');
 assert.equal(state.tasks.find(x=>x.key==='test-13').state,'UNCERTAIN');
 assert.equal(state.workflow.usage.dailyAttempted,2);assert.equal(state.workflow.usage.monthlyVerified,1);
 // Return to default dry-run state in this isolated test DB.
 await restarted.setControl({paused:false,dryRun:true},'fixture-admin');
 await assert.rejects(()=>restarted.submitTask(userId,'test-12',body));await assert.rejects(()=>restarted.submitTask(userId,'test-13',body));
 const doc=await reopened.collection('application_agent_accounts').findOne({userId});
 const metrics=summarizeAgentTasks(doc.tasks);assert.equal(metrics.verified,1);assert.equal(metrics.uncertain,1);assert.equal(metrics.pending,1);assert.equal(calls[12],1);assert.equal(calls[13],1);
 await reopened.close();
 console.log('PASS controlled HTTP employer receiver + actual isolated Mongo: missing fact paused per task, custom question no POST, other tasks progressed, concurrent duplicate one accepted receipt, post-timeout uncertain and no retry after reconnect, deduplicated count exactly one. NO external requests or production/candidate DB receipt.');
})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>{gh.submit=orig;delete process.env.GREENHOUSE_AUTHORIZED_BOARDS;delete process.env.AGENT_ALLOW_LIVE_SUBMISSIONS;receiver.closeAllConnections();receiver.close();});
