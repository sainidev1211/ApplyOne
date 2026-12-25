'use strict';
// Actual isolated Mongo outbox and consent, synthetic-only projection and fake
// remote workbook. Never contacts Google. Test advances lease timestamp to
// simulate suspension/expiry without a 5-minute sleep.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const mongoose=require('mongoose');
const {OperationalSheetsService,CONSENT_VERSION}=require('../dist/src/operational-sheets/operational-sheets.module.js');
const {project}=require('../dist/src/operational-sheets/projection.js');
const uri=process.env.WORKFLOW_TEST_MONGO_URI;
if(process.env.APPLYONE_CONTROLLED_WORKFLOW_TEST!=='true'||uri!=='mongodb://127.0.0.1:27018')throw Error('Isolated loopback Mongo fixture required.');
(async()=>{
 const db='applyone_sheet_recovery_'+randomUUID().replaceAll('-',''),cn=await mongoose.createConnection(uri+'/'+db).asPromise();
 const config={enabled:true,spreadsheetId:'fake-sheet-fixture',owner:'owner@example.test',account:'writer@test.iam.gserviceaccount.com',privateKey:'never-used'};
 let workbook,brokenProjection=false,hold=false,throwAfterWrite=false,unblock,enteredResolve;
 const entered=()=>new Promise(r=>{enteredResolve=r;});
 const svc=()=>{
  const s=new OperationalSheetsService(cn,{});s.config=config;
  s.client={replace:async(snap,check)=>{
   if(!await check())throw Error('Controlled fence rejection');
   if(hold){hold=false;enteredResolve();await new Promise(r=>{unblock=r;});workbook=snap;if(throwAfterWrite)throw Error('Controlled ambiguous request');}
   else workbook=snap;
  }};
  s.generate=async()=>{
   if(brokenProjection)throw Error('Controlled SQL projection unavailable');
   const {cs,key}=await s.consentFingerprint();
   const activeIds=cs.map(c=>c.userId);
   return {...project(activeIds.map(id=>({id,consent:true,profile:{role:'USER',isActive:true,fullName:'Synthetic '+id,email:id+'@example.test'}})),[]),consentKey:key,activeIds};
  };
  return s;
 };
 try{
  await cn.collection('users').insertMany(['candidate-a','candidate-b'].map(_id=>({_id,role:'USER',isActive:true})));
  const a=svc();await a.onModuleInit();
  const job='authoritative-operational-projection',outbox=cn.collection('operational_sheets_outbox');
  const consent=(s,id,enabled)=>s.consent(id,{enabled,noticeVersion:CONSENT_VERSION});
  await consent(a,'candidate-a',true);await consent(a,'candidate-b',true);
  assert.equal((await a.reconcile()).status,'SYNCED');
  assert.equal(workbook.rows.USERS.length,3);
  for(const uncertain of [false,true]){
   // Worker A holds an in-flight request, lease expires, worker B syncs newer
   // revoked state, and worker A writes late or fails ambiguously.
   await consent(a,'candidate-a',true);
   hold=true;throwAfterWrite=uncertain;const wait=entered();
   const old=a.reconcile();await wait;
   const b=svc();await consent(b,'candidate-a',false);
   await outbox.updateOne({_id:job},{$set:{leaseUntil:new Date(0)}});
   assert.equal((await b.reconcile()).status,'SYNCED');
   assert.ok(!JSON.stringify(workbook).includes('candidate-a@example.test'));
   const generation=(await outbox.findOne({_id:job})).generation;
   unblock();assert.equal((await old).status,'PENDING');
   const dirty=await outbox.findOne({_id:job});assert.ok(dirty.generation>generation);assert.equal(dirty.status,'PENDING');assert.ok(dirty.nextAt<=new Date());
   assert.equal((await b.reconcile()).status,'SYNCED');
   assert.ok(!JSON.stringify(workbook).includes('candidate-a@example.test'));
  }
  // Revocation must not leave stale external PII just because SQL/source
  // projection cannot be computed: blank only the dedicated derived workbook.
  await consent(a,'candidate-a',true);await a.reconcile();
  await consent(a,'candidate-a',false);brokenProjection=true;
  assert.equal((await a.reconcile()).status,'RETRY_PENDING');
  assert.equal(workbook.rows.USERS.length,1);
  assert.equal((await outbox.findOne({_id:job})).rowCount,0);
  brokenProjection=false;await a.markDirty();assert.equal((await a.reconcile()).status,'SYNCED');
  assert.ok(JSON.stringify(workbook).includes('candidate-b@example.test'));
  assert.ok(!JSON.stringify(workbook).includes('candidate-a@example.test'));
  console.log('PASS real Mongo Sheets outbox: late expired-worker success/ambiguous write requeues; consent-aware blank fallback and recovery');
 }finally{await cn.dropDatabase();await cn.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
