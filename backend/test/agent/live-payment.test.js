'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {gatewayMode,liveReadinessDiagnostics,liveReady,matchesLiveCapture,settleLiveCapture,revokeRefundedCapture}=require('../../src/payments/live-checkout.js');
const env={ENABLE_NEW_CHECKOUT:'true',ENABLE_LIVE_CHECKOUT:'true',RAZORPAY_TEST_MODE:'false',RAZORPAY_KEY_ID:'rzp_live_mock',RAZORPAY_KEY_SECRET:'mock',RAZORPAY_WEBHOOK_SECRET:'mock',APPLYONE_PAID_AUTOMATION_READY:'true',AGENT_ALLOW_LIVE_SUBMISSIONS:'true',AGENT_ALLOW_BACKGROUND_SUBMISSIONS:'true',APPLYONE_AUTOMATION_MODE:'external'};
const now=new Date('2026-12-25T00:00:00Z');
const worker={mode:'AUTHORIZED_ONLY',state:'COMPLETED',heartbeatAt:now,lastSuccessfulAt:now};
const connection=(w=worker,c={paused:false,dryRun:false})=>({collection:n=>({findOne:async()=>n==='application_agent_control'?c:w})});
test('live checkout requires live credentials plus explicit ready flags and real worker heartbeat',async()=>{
 assert.equal(gatewayMode({}),null);assert.equal(gatewayMode(env),'LIVE');assert.equal(gatewayMode({...env,RAZORPAY_KEY_ID:'rzp_test_mock'}),null);
 assert.equal(await liveReady(connection(),env,now),true);
 assert.equal(await liveReady(connection({...worker,lastSuccessfulAt:new Date(+now+1000)}),env,now),false);
 for(const key of ['ENABLE_NEW_CHECKOUT','ENABLE_LIVE_CHECKOUT','APPLYONE_PAID_AUTOMATION_READY','AGENT_ALLOW_BACKGROUND_SUBMISSIONS','AGENT_ALLOW_LIVE_SUBMISSIONS','APPLYONE_AUTOMATION_MODE','RAZORPAY_WEBHOOK_SECRET'])assert.equal(await liveReady(connection(),{...env,[key]:''},now),false,key);
 assert.equal(await liveReady(connection({...worker,mode:'DRY_RUN'}),env,now),false);assert.equal(await liveReady(connection(worker,{paused:false,dryRun:true}),env,now),false);assert.equal(await liveReady(connection(),env,new Date(+now+181000)),false);
});
const record={_id:'mongo',id:'my-order-receipt',userId:'candidate',planId:'professional',testMode:false,razorpayOrderId:'order_xyz',currency:'INR',amount:299,status:'PENDING'};
const entity={id:'pay_xyz',order_id:'order_xyz',status:'captured',captured:true,amount:29900,amount_refunded:0,currency:'INR'};
const order={id:'order_xyz',status:'paid',amount:29900,amount_paid:29900,currency:'INR',receipt:record.id};
test('live readiness diagnostics expose exact blocking reasons without leaking secrets',async()=>{
 const secretEnv={...env,RAZORPAY_KEY_ID:'rzp_live_SECRETKEY123',RAZORPAY_KEY_SECRET:'top-secret-value',RAZORPAY_WEBHOOK_SECRET:'webhook-secret-value',ENABLE_LIVE_CHECKOUT:'false'};
 const diag=await liveReadinessDiagnostics(connection(),secretEnv,now);
 assert.equal(diag.ready,false);
 assert.equal(diag.checks.enableLiveCheckout,false);
 assert.equal(diag.checks.razorpayKeySecretPresent,true);
 assert.equal(diag.checks.razorpayWebhookSecretPresent,true);
 assert.ok(diag.reasons.some(r=>r.includes('ENABLE_LIVE_CHECKOUT')));
 const serialized=JSON.stringify(diag);
 assert.ok(!serialized.includes('SECRETKEY123'));
 assert.ok(!serialized.includes('top-secret-value'));
 assert.ok(!serialized.includes('webhook-secret-value'));
 const staleDiag=await liveReadinessDiagnostics(connection(worker,{paused:true,dryRun:true}),env,new Date(+now+200000));
 assert.equal(staleDiag.ready,false);
 assert.equal(staleDiag.checks.workerHeartbeatFresh,false);
 assert.equal(staleDiag.checks.controlNotPaused,false);
 assert.equal(staleDiag.checks.controlNotDryRun,false);
 assert.equal(staleDiag.worker.state,'COMPLETED');
 assert.equal(staleDiag.control.paused,true);
 assert.equal(staleDiag.control.dryRun,true);
 const okDiag=await liveReadinessDiagnostics(connection(),env,now);
 assert.equal(okDiag.ready,true);
 assert.deepEqual(okDiag.reasons,[]);
});
test('live capture requires exact amount, paid order, receipt, no refund and non-test record',()=>{
 assert.equal(matchesLiveCapture(record,entity,order),true);
 for(const e of [{amount:1},{amount_refunded:1},{status:'authorized'},{currency:'USD'},{order_id:'other'}])assert.equal(matchesLiveCapture(record,{...entity,...e},order),false);
 for(const o of [{status:'attempted'},{receipt:'other'},{amount_paid:0}])assert.equal(matchesLiveCapture(record,entity,{...order,...o}),false);
 assert.equal(matchesLiveCapture({...record,testMode:true},entity,order),false);
});
test('idempotent capture commits one 30-day subscription; refunded payment cannot reactivate',async()=>{
 let row={...record},sub=null,fail=true;
 const payments={updateOne:async(q,u)=>{if(q.status!==row.status)return {modifiedCount:0};row={...row,...u.$set};return {modifiedCount:1}},findById:()=>({lean:async()=>row})};
 const subscriptions={updateOne:async(q,u)=>{if(fail){fail=false;throw Error('simulated interrupted write')}if(!sub)sub={...u.$setOnInsert};return {modifiedCount:1}}};
 await assert.rejects(settleLiveCapture(payments,subscriptions,record,entity,order,now));
 assert.equal(row.status,'CAPTURE_VERIFIED');assert.equal(sub,null);
 assert.equal(await settleLiveCapture(payments,subscriptions,record,entity,order,new Date(+now+86400000)),true);
 const expiration=+sub.expiresAt;assert.equal(expiration,+now+30*86400000);assert.equal(sub.autoRenew,false);assert.equal(row.status,'SUCCESS');assert.equal(row.subscriptionId,sub.id);
 assert.equal(await settleLiveCapture(payments,subscriptions,row,entity,order,new Date(+now+86400000)),true);assert.equal(+sub.expiresAt,expiration);
 row.status='REFUNDED';assert.equal(await settleLiveCapture(payments,subscriptions,row,entity,order,now),false);
});


function refundFixture(onCaptureInsert){
 let row={...record},sub=null;
 const matches=(doc,q)=>!!doc&&Object.entries(q).every(([key,value])=>{
  if(key==='$or')return value.some(v=>matches(doc,v));
  if(value&&typeof value==='object'){
   if('$in' in value)return value.$in.includes(doc[key]);
   if('$eq' in value)return value.$eq===null?doc[key]==null:doc[key]===value.$eq;
   if('$ne' in value)return doc[key]!==value.$ne;
  }
  return doc[key]===value;
 });
 const payments={
  findOne:q=>({lean:async()=>matches(row,q)?{...row}:null}),
  findById:()=>({lean:async()=>({...row})}),
  updateOne:async(q,u)=>{if(!matches(row,q))return {modifiedCount:0};row={...row,...u.$set};return {modifiedCount:1}},
 };
 const subscriptions={
  updateOne:async(q,u)=>{
   if(u.$setOnInsert){
    if(onCaptureInsert)await onCaptureInsert(payments,subscriptions);
    if(!sub)sub={...u.$setOnInsert};
    return {modifiedCount:1};
   }
   if(!matches(sub,q))return {modifiedCount:0};
   sub={...sub,...u.$set};return {modifiedCount:1};
  },
 };
 return {payments,subscriptions,row:()=>row,sub:()=>sub,setRow:v=>{row={...row,...v}}};
}
test('refund racing staged capture cancels subsequently inserted subscription',async()=>{
 const f=refundFixture(async(payments,subscriptions)=>{
  assert.equal(await revokeRefundedCapture(payments,subscriptions,entity.id,order.id),true);
 });
 assert.equal(await settleLiveCapture(f.payments,f.subscriptions,record,entity,order,now),false);
 assert.equal(f.row().status,'REFUNDED');
 assert.equal(f.sub().status,'CANCELLED');
 const cancelledAt=f.sub().cancelledAt;
 assert.equal(await revokeRefundedCapture(f.payments,f.subscriptions,entity.id,order.id),true);
 assert.equal(f.sub().cancelledAt,cancelledAt);
 assert.equal(await settleLiveCapture(f.payments,f.subscriptions,record,entity,order,now),false);
});
test('refund cannot cancel another payment on same order or wrong order',async()=>{
 const f=refundFixture();
 assert.equal(await settleLiveCapture(f.payments,f.subscriptions,record,entity,order,now),true);
 assert.equal(await revokeRefundedCapture(f.payments,f.subscriptions,'pay_wrong',order.id),false);
 assert.equal(await revokeRefundedCapture(f.payments,f.subscriptions,entity.id,'order_wrong'),false);
 assert.equal(f.sub().status,'ACTIVE');
 assert.equal(await revokeRefundedCapture(f.payments,f.subscriptions,entity.id,order.id),true);
 assert.equal(f.sub().status,'CANCELLED');
});
test('stale pending refund read cannot cancel a different capture that wins the update',async()=>{
 const f=refundFixture();
 const find=f.payments.findOne;
 f.payments.findOne=q=>({lean:async()=>{
  const pending=await find(q).lean();
  await settleLiveCapture(f.payments,f.subscriptions,record,{...entity,id:'pay_other'},order,now);
  return pending;
 }});
 assert.equal(await revokeRefundedCapture(f.payments,f.subscriptions,entity.id,order.id),false);
 assert.equal(f.row().razorpayPaymentId,'pay_other');assert.equal(f.row().status,'SUCCESS');
 assert.equal(f.sub().status,'ACTIVE');
});
