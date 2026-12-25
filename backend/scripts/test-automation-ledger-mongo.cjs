'use strict';
// Uses exclusively a fresh isolated test database on an explicitly supplied local Mongo server.
const {MongoClient}=require('mongoose').mongo;
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const {AutomationLedger}=require('../src/agent/automation-ledger.js');
const uri=process.env.LEDGER_TEST_MONGO_URI;
if(!uri||!/^mongodb:\/\/(?:127\.0\.0\.1|localhost):\d+\/?$/.test(uri))
 throw Error('Set LEDGER_TEST_MONGO_URI to an isolated loopback Mongo URI without database or credentials.');
(async()=>{
 const client=new MongoClient(uri);await client.connect();
 const db=client.db('applyone_ledger_test_'+randomUUID().replaceAll('-',''));
 try{
  const ledger=new AutomationLedger(db);await ledger.init();
  const claims=db.collection('application_automation_reservations');
  const indexes=await claims.indexes();
  for(const key of ['companyKey','jobKey']){
   assert.ok(indexes.some(i=>i.unique&&i.key.userId===1&&i.key[key]===1&&i.partialFilterExpression?.blocking===true));
  }
  const base={companyId:'company',companyName:'Example',jobId:'job',dailyLimit:3,monthlyLimit:10};
  const r=await Promise.all(['a','a','b','c'].map(userId=>ledger.reserve({userId,...base})));
  assert.equal(r.filter(x=>x.ok).length,3);
  const a=r[0].ok?r[0]:r[1];
  await assert.rejects(()=>claims.insertOne({_id:'duplicate-company',userId:'a',companyKey:'id:company',jobKey:'other',blocking:true}),e=>e.code===11000);
  await assert.rejects(()=>claims.insertOne({_id:'duplicate-job',userId:'a',companyKey:'other',jobKey:'id:job',blocking:true}),e=>e.code===11000);
  const transitions=await Promise.all([ledger.transition({userId:'a',reservationId:a.reservationId,state:'DISPATCHING'}),ledger.transition({userId:'a',reservationId:a.reservationId,state:'DISPATCHING'})]);
  assert.equal(transitions.filter(x=>x.ok).length,1);
  await ledger.transition({userId:'a',reservationId:a.reservationId,state:'UNCERTAIN'});
  const fresh=new AutomationLedger(db);
  assert.equal((await fresh.getReservation('a',a.reservationId)).state,'UNCERTAIN');
  assert.equal((await fresh.reserve({userId:'a',...base})).ok,false);
  assert.equal((await fresh.usage('a',base)).dailyAttempted,1);
  assert.equal((await fresh.usage('a',base)).dailyVerified,0);
  const b=r[2];assert.ok(b.ok);await fresh.transition({userId:'b',reservationId:b.reservationId,state:'CANCELLED'});
  assert.ok((await fresh.reserve({userId:'b',...base})).ok);
  console.log('PASS actual Mongo isolated database: both unique partial compound indexes enforced, 3 users independent, race/dispatch once, cancellation release, uncertain persistent after new ledger.');
 }finally{await client.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
