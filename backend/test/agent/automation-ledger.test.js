'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {AutomationLedger,identity}=require('../../src/agent/automation-ledger.js');
const lookup=(obj,path)=>path.split('.').reduce((o,k)=>o?.[k],obj);
const put=(obj,path,value)=>{const parts=path.split('.');const key=parts.pop();parts.reduce((o,k)=>o[k],obj)[key]=structuredClone(value);};
function fixture(){
 const docs=new Map(),claimDocs=new Map();let now=new Date('2026-12-20T12:00:00Z');
 const store={createIndex:async()=>{},findOne:async q=>docs.has(q._id)?structuredClone(docs.get(q._id)):null,updateOne:async(q,u,opts)=>{
  let d=docs.get(q._id);
  if(!d&&opts?.upsert){docs.set(q._id,structuredClone(u.$setOnInsert));return {upsertedCount:1};}
  if(!d||Object.entries(q).some(([k,v])=>lookup(d,k)!==v))return {modifiedCount:0};
  for(const[k,v]of Object.entries(u.$push||{}))lookup(d,k).push(structuredClone(v));
  for(const[k,v]of Object.entries(u.$set||{}))put(d,k,v);
  for(const[k,v]of Object.entries(u.$inc||{}))put(d,k,lookup(d,k)+v);
  return {modifiedCount:1};
 }};
 const claims={
  createIndex:async()=>{},
  findOne:async q=>[...claimDocs.values()].find(d=>Object.entries(q).every(([k,v])=>d[k]===v))||null,
  insertOne:async d=>{if([...claimDocs.values()].some(x=>x.userId===d.userId&&x.blocking&&(x.companyKey===d.companyKey||x.jobKey===d.jobKey))){const e=Error('duplicate');e.code=11000;throw e;}claimDocs.set(d._id,structuredClone(d));},
  updateOne:async(q,u)=>{const d=claimDocs.get(q._id);if(!d||!Object.entries(q).every(([k,v])=>d[k]===v))return {modifiedCount:0};Object.assign(d,structuredClone(u.$set));return {modifiedCount:1};},
  updateMany:async(q,u)=>{let modifiedCount=0;for(const d of claimDocs.values())if(d.userId===q.userId&&d.blocking===q.blocking&&q._id.$in.includes(d._id)){Object.assign(d,structuredClone(u.$set));modifiedCount++;}return {modifiedCount};}
 };
 return {ledger:new AutomationLedger({collection:name=>name==='application_automation_reservations'?claims:store},{clock:()=>new Date(now)}),docs,claimDocs,setNow:v=>now=new Date(v)};
}
const base={companyId:'c1',companyName:'Example Company',jobId:'j1',applicationUrl:'https://jobs.lever.co/board/abc/apply?source=tracking',dailyLimit:2,monthlyLimit:3};
test('three users independently reserve same company, concurrent duplicate once per user',async()=>{
 const {ledger}=fixture();const result=await Promise.all([ledger.reserve({userId:'a',...base}),ledger.reserve({userId:'a',...base,jobId:'j2'}),ledger.reserve({userId:'b',...base}),ledger.reserve({userId:'c',...base})]);
 assert.equal(result.filter(r=>r.ok).length,3);
 assert.equal(result.filter(r=>r.reason==='DUPLICATE_COMPANY_OR_JOB').length,1);
});
test('concurrent dispatch only once; verified and uncertain are never resent or released',async()=>{
 const {ledger,docs}=fixture();const a=await ledger.reserve({userId:'a',...base});
 const r=await Promise.all([ledger.transition({userId:'a',reservationId:a.reservationId,state:'DISPATCHING'}),ledger.transition({userId:'a',reservationId:a.reservationId,state:'DISPATCHING'})]);
 assert.equal(r.filter(x=>x.ok).length,1);
 assert.equal((await ledger.transition({userId:'a',reservationId:a.reservationId,state:'VERIFIED_SUBMITTED'})).reason,'RECEIPT_REQUIRED');
 assert.ok((await ledger.transition({userId:'a',reservationId:a.reservationId,state:'VERIFIED_SUBMITTED',receipt:'mock-provider-id'})).ok);
 assert.equal((await ledger.reserve({userId:'a',...base,jobId:'new',companyId:'alias'})).ok,false);
 assert.equal((await ledger.transition({userId:'a',reservationId:a.reservationId,state:'CANCELLED'})).ok,false);
 const b=await ledger.reserve({userId:'a',...base,companyId:'c2',companyName:'Second',jobId:'j2',applicationUrl:'https://jobs.lever.co/second/abc'});
 assert.ok(b.ok);await ledger.transition({userId:'a',reservationId:b.reservationId,state:'DISPATCHING'});await ledger.transition({userId:'a',reservationId:b.reservationId,state:'UNCERTAIN'});
 assert.equal((await ledger.transition({userId:'a',reservationId:b.reservationId,state:'DISPATCHING'})).ok,false);
 const u=await ledger.usage('a',base);assert.equal(u.dailyAttempted,2);assert.equal(u.dailyVerified,1);assert.equal(u.dailyReserved,0);
 assert.deepEqual(docs.get('a').reservations[0].history.map(h=>h.state),['RESERVED','DISPATCHING','VERIFIED_SUBMITTED']);
});
test('daily/monthly quota includes reserved and dispatch attempts, cancellation predispatch releases',async()=>{
 const {ledger}=fixture();const reserve=(companyId,jobId)=>ledger.reserve({userId:'a',...base,companyId,companyName:companyId,jobId,applicationUrl:null,dailyLimit:1,monthlyLimit:2});
 const [a,b]=await Promise.all([reserve('c1','j1'),reserve('c2','j2')]);const ok=a.ok?a:b,other=a.ok?b:a;
 assert.equal(other.reason,'QUOTA_EXHAUSTED');assert.ok((await ledger.transition({userId:'a',reservationId:ok.reservationId,state:'CANCELLED'})).ok);
 const c=await reserve('c3','j3');assert.ok(c.ok);await ledger.transition({userId:'a',reservationId:c.reservationId,state:'DISPATCHING'});
 assert.ok((await ledger.transition({userId:'a',reservationId:c.reservationId,state:'FAILED_CONCLUSIVE',reason:'provider confirmed no submission'})).ok);
 assert.equal((await reserve('c3','j3')).reason,'QUOTA_EXHAUSTED');
});
test('legacy reported company alias stops repeat without falsely becoming verified',async()=>{
 const {ledger}=fixture();const blocked=await ledger.reserve({userId:'a',...base,manualTasks:[{company:'EXAMPLE   COMPANY',state:'USER_REPORTED'}]});
 assert.equal(blocked.reason,'EXISTING_APPLICATION');assert.equal((await ledger.usage('a',base)).dailyVerified,0);
 assert.equal(identity({applicationUrl:'https://boards.greenhouse.io/x/jobs/1?ref=test'}).applicationUrl,'https://job-boards.greenhouse.io/x/jobs/1');
});
test('timezone locked and reserved period expires before dispatch, monthly attempts carry forward',async()=>{
 const {ledger,setNow}=fixture();const a=await ledger.reserve({userId:'a',...base});
 assert.equal((await ledger.reserve({userId:'a',...base,timezone:'UTC'})).reason,'TIMEZONE_LOCKED');
 setNow('2026-12-21T12:00:00Z');
 assert.equal((await ledger.transition({userId:'a',reservationId:a.reservationId,state:'DISPATCHING'})).reason,'RESERVATION_PERIOD_EXPIRED');
 assert.ok((await ledger.transition({userId:'a',reservationId:a.reservationId,state:'CANCELLED'})).ok);
});

test('dispatch gate refuses missing claim and stale claim release is terminal-only',async()=>{
 const {ledger,claimDocs}=fixture(),a=await ledger.reserve({userId:'a',...base});
 assert.equal((await ledger.getReservation('a',a.reservationId)).claimPresent,true);
 claimDocs.delete(a.reservationId);
 assert.equal((await ledger.transition({userId:'a',reservationId:a.reservationId,state:'DISPATCHING'})).reason,'INDEX_CLAIM_MISSING');
 assert.equal((await ledger.getReservation('b',a.reservationId)),null);
 assert.ok((await ledger.transition({userId:'a',reservationId:a.reservationId,state:'CANCELLED'})).ok);
 const b=await ledger.reserve({userId:'a',...base});
 assert.ok(b.ok);await ledger.transition({userId:'a',reservationId:b.reservationId,state:'DISPATCHING'});await ledger.transition({userId:'a',reservationId:b.reservationId,state:'UNCERTAIN'});
 assert.equal((await ledger.getReservation('a',b.reservationId)).claimPresent,true);
 assert.equal(claimDocs.get(b.reservationId).blocking,true);
});
test('duplicate indexed claim fail-closes and cancels solely before dispatch',async()=>{
 const {ledger,claimDocs,docs}=fixture();
 claimDocs.set('stale',{_id:'stale',userId:'a',companyKey:'id:c1',jobKey:'id:other',blocking:true});
 const a=await ledger.reserve({userId:'a',...base});
 assert.equal(a.reason,'DUPLICATE_INDEXED_CLAIM');
 assert.equal(docs.get('a').reservations[0].state,'CANCELLED');
 assert.equal(claimDocs.get('stale').blocking,true);
});

test('restart cleanup cancels only old unequivocally reserved; irreversible and other users held',async()=>{
 const {ledger,docs,claimDocs,setNow}=fixture();
 const a=await ledger.reserve({userId:'a',...base});
 const b=await ledger.reserve({userId:'a',...base,companyId:'c2',companyName:'Other',jobId:'j2',applicationUrl:null});
 const c=await ledger.reserve({userId:'b',...base});
 await ledger.transition({userId:'a',reservationId:b.reservationId,state:'DISPATCHING'});
 setNow('2026-12-20T12:20:00Z');
 const r=await ledger.recover('a');assert.equal(r.cancelled,1);assert.equal(r.held,1);
 assert.equal((await ledger.getReservation('a',a.reservationId)).state,'CANCELLED');
 assert.equal((await ledger.getReservation('a',b.reservationId)).state,'DISPATCHING');
 assert.equal(claimDocs.get(a.reservationId).blocking,false);
 assert.equal(claimDocs.get(b.reservationId).blocking,true);
 assert.equal((await ledger.getReservation('b',c.reservationId)).state,'RESERVED');
 assert.equal((await ledger.transition({userId:'a',reservationId:a.reservationId,state:'DISPATCHING'})).ok,false);
 assert.ok(docs.get('a').reservations[0].history.some(h=>h.state==='CANCELLED'));
});
test('recover and dispatch same stale reservation mutually exclusive',async()=>{
 const {ledger,setNow,claimDocs}=fixture();
 const a=await ledger.reserve({userId:'a',...base});
 setNow('2026-12-20T12:20:00Z');
 const [recovered,dispatch]=await Promise.all([ledger.recover('a'),ledger.transition({userId:'a',reservationId:a.reservationId,state:'DISPATCHING'})]);
 const row=await ledger.getReservation('a',a.reservationId);
 assert.ok((recovered.cancelled===1&&!dispatch.ok&&row.state==='CANCELLED'&&!claimDocs.get(a.reservationId).blocking)||(!recovered.cancelled&&dispatch.ok&&row.state==='DISPATCHING'&&claimDocs.get(a.reservationId).blocking));
});
test('IST day and month crossing preserves attempted history and fails closed before dispatch',async()=>{
 const {ledger,setNow}=fixture();
 setNow('2026-12-31T18:29:00Z');
 const one=await ledger.reserve({userId:'a',...base});
 await ledger.transition({userId:'a',reservationId:one.reservationId,state:'DISPATCHING'});
 await ledger.transition({userId:'a',reservationId:one.reservationId,state:'UNCERTAIN'});
 const two=await ledger.reserve({userId:'a',...base,companyId:'c2',companyName:'Second',jobId:'j2',applicationUrl:null});
 setNow('2026-12-31T18:31:00Z');
 assert.equal((await ledger.transition({userId:'a',reservationId:two.reservationId,state:'DISPATCHING'})).reason,'RESERVATION_PERIOD_EXPIRED');
 const u=await ledger.usage('a',base);assert.equal(u.dailyAttempted,0);assert.equal(u.monthlyAttempted,0);
 assert.equal((await ledger.getReservation('a',one.reservationId)).state,'UNCERTAIN');
});
test('stale terminal claim reconciles and malformed reserved dispatch evidence held',async()=>{
 const {ledger,docs,claimDocs,setNow}=fixture();
 const a=await ledger.reserve({userId:'a',...base});
 await ledger.transition({userId:'a',reservationId:a.reservationId,state:'CANCELLED'});
 claimDocs.get(a.reservationId).blocking=true;
 // Simulate crash after ledger cancellation but before claim release.
 const r=await ledger.recover('a');assert.equal(r.released,1);
 const b=await ledger.reserve({userId:'a',...base});
 docs.get('a').reservations[1].dispatchedAt=new Date('2026-12-20T12:00:00Z');
 setNow('2026-12-20T12:30:00Z');
 assert.equal((await ledger.recover('a')).cancelled,0);
 assert.equal((await ledger.transition({userId:'a',reservationId:b.reservationId,state:'CANCELLED'})).reason,'DISPATCH_EVIDENCE_PRESENT');
});
