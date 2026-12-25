'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {gatewayMode,liveReady,matchesLiveCapture,settleLiveCapture}=require('../../src/payments/live-checkout.js');
const env={ENABLE_NEW_CHECKOUT:'true',ENABLE_LIVE_CHECKOUT:'true',RAZORPAY_TEST_MODE:'false',RAZORPAY_KEY_ID:'rzp_live_mock',RAZORPAY_KEY_SECRET:'mock',RAZORPAY_WEBHOOK_SECRET:'mock',APPLYONE_PAID_AUTOMATION_READY:'true',AGENT_ALLOW_LIVE_SUBMISSIONS:'true',AGENT_ALLOW_BACKGROUND_SUBMISSIONS:'true',APPLYONE_AUTOMATION_MODE:'external'};
const now=new Date('2026-12-25T00:00:00Z');
const worker={mode:'AUTHORIZED_ONLY',state:'COMPLETED',heartbeatAt:now,lastSuccessfulAt:now};
const connection=(w=worker,c={paused:false,dryRun:false})=>({collection:n=>({findOne:async()=>n==='application_agent_control'?c:w})});
test('live checkout requires live credentials plus explicit ready flags and real worker heartbeat',async()=>{
 assert.equal(gatewayMode({}),null);assert.equal(gatewayMode(env),'LIVE');assert.equal(gatewayMode({...env,RAZORPAY_KEY_ID:'rzp_test_mock'}),null);
 assert.equal(await liveReady(connection(),env,now),true);
 for(const key of ['ENABLE_NEW_CHECKOUT','ENABLE_LIVE_CHECKOUT','APPLYONE_PAID_AUTOMATION_READY','AGENT_ALLOW_BACKGROUND_SUBMISSIONS','AGENT_ALLOW_LIVE_SUBMISSIONS','APPLYONE_AUTOMATION_MODE','RAZORPAY_WEBHOOK_SECRET'])assert.equal(await liveReady(connection(),{...env,[key]:''},now),false,key);
 assert.equal(await liveReady(connection({...worker,mode:'DRY_RUN'}),env,now),false);assert.equal(await liveReady(connection(worker,{paused:false,dryRun:true}),env,now),false);assert.equal(await liveReady(connection(),env,new Date(+now+181000)),false);
});
const record={_id:'mongo',id:'my-order-receipt',userId:'candidate',planId:'professional',testMode:false,razorpayOrderId:'order_xyz',currency:'INR',amount:299,status:'PENDING'};
const entity={id:'pay_xyz',order_id:'order_xyz',status:'captured',captured:true,amount:29900,amount_refunded:0,currency:'INR'};
const order={id:'order_xyz',status:'paid',amount:29900,amount_paid:29900,currency:'INR',receipt:record.id};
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
