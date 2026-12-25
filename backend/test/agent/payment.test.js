'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const {enabled,amountForPlan,verifyHmac,matchesCapture,settleTestCapture}=require('../../src/payments/test-checkout.js');
const env={ENABLE_NEW_CHECKOUT:'true',RAZORPAY_TEST_MODE:'true',RAZORPAY_KEY_ID:'rzp_test_example',RAZORPAY_KEY_SECRET:'mock-not-credential',RAZORPAY_WEBHOOK_SECRET:'mock-webhook'};
test('test checkout requires explicit flags, test key, and both secrets; live key denied',()=>{
 assert.equal(enabled({}),false);assert.equal(enabled(env),true);
 assert.equal(enabled({...env,RAZORPAY_KEY_ID:'rzp_live_example'}),false);
 for(const key of ['ENABLE_NEW_CHECKOUT','RAZORPAY_TEST_MODE','RAZORPAY_KEY_SECRET','RAZORPAY_WEBHOOK_SECRET'])assert.equal(enabled({...env,[key]:''}),false);
});
test('exact active INR plan tier prices only',()=>{
 for(const [slug,price] of Object.entries({professional:299,premium:399,elite:499}))assert.equal(amountForPlan({slug,currency:'INR',monthlyPrice:price,status:'ACTIVE'}),price*100);
 for(const override of [{currency:'USD'},{monthlyPrice:1},{status:'INACTIVE'},{slug:'other'},{monthlyPrice:399}])assert.equal(amountForPlan({slug:'professional',currency:'INR',monthlyPrice:299,status:'ACTIVE',...override}),null);
});
test('HMAC for server-selected order and raw webhook, reject tampering',()=>{
 const body='order_example|pay_example', secret='mock-test';
 const signature=createHmac('sha256',secret).update(body).digest('hex');
 assert.equal(verifyHmac(secret,body,signature),true);
 assert.equal(verifyHmac(secret,'order_other|pay_example',signature),false);
 assert.equal(verifyHmac(secret,body,'bad'),false);
 const webhook=Buffer.from('{"event":"payment.captured"}'), sig=createHmac('sha256',secret).update(webhook).digest('hex');
 assert.equal(verifyHmac(secret,webhook,sig),true);
 assert.equal(verifyHmac(secret,Buffer.from(webhook+' '),sig),false);
});
const record={_id:'mongo-test',testMode:true,razorpayOrderId:'order_example',amount:299,currency:'INR',status:'PENDING'};
const capture={id:'pay_example',order_id:'order_example',amount:29900,currency:'INR',status:'captured',captured:true};
test('only matching captured amount/order/currency in test record accepted',()=>{
 assert.equal(matchesCapture(record,capture),true);
 for(const change of [{amount:100},{currency:'USD'},{order_id:'order_wrong'},{status:'authorized'},{captured:false}])assert.equal(matchesCapture(record,{...capture,...change}),false);
 assert.equal(matchesCapture({...record,testMode:false},capture),false);
});
test('concurrent signed webhook and callback settle once, no live status or entitlements',async()=>{
 let row={...record},writes=0;
 const model={updateOne:async(q,u)=>{if(row.status!==q.status||row.testMode!==q.testMode||row.razorpayOrderId!==q.razorpayOrderId)return {modifiedCount:0};writes++;row={...row,...u.$set};return {modifiedCount:1}},findById:()=>({lean:async()=>row})};
 let values=await Promise.all([settleTestCapture(model,record,capture),settleTestCapture(model,record,capture)]);
 assert.deepEqual(values,[true,true]);assert.equal(writes,1);assert.equal(row.status,'TEST_CAPTURED');assert.equal(await settleTestCapture(model,row,{...capture,id:'pay_other'}),false);assert.equal(await settleTestCapture(model,row,capture),true);
});
