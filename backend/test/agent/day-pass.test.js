'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {amountForPlan,dayPrices,dayAttempts}=require('../../src/payments/test-checkout.js');
const {entitlement,usageWindow,sameAccess}=require('../../src/agent/entitlement.js');
const {matchesLiveCapture,settleLiveCapture}=require('../../src/payments/live-checkout.js');
const {snapshot}=require('../../src/agent/automation-ledger.js');
const start=new Date('2026-12-25T16:00:00Z'),end=new Date(+start+86400000);
test('exact day-pass price for each monthly plan and separate amount bands',()=>{
 for(const [slug,monthlyPrice] of Object.entries({professional:299,premium:399,elite:499})){
  const plan={slug,monthlyPrice,status:'ACTIVE',currency:'INR'};
  assert.equal(amountForPlan(plan,'DAY'),dayPrices[slug]*100);
  assert.equal(amountForPlan(plan,'MONTH'),monthlyPrice*100);
  assert.equal(amountForPlan(plan,'YEAR'),null);
 }
});
test('only exact non-test day capture grants bounded 24-hour entitlement',async()=>{
 const row={id:'pass',billingPeriod:'DAY',startDate:start,expiresAt:end,plans:[{slug:'professional',monthlyPrice:299,status:'ACTIVE',currency:'INR'}],captures:[{billingPeriod:'DAY',amount:12}]};
 const db=rows=>({collection:()=>({aggregate:()=>({toArray:async()=>rows})})});
 const access=await entitlement(db([row]),'candidate',new Date(+start+1));assert.equal(access.allowed,true);assert.equal(access.limits.monthlyApplications,dayAttempts.professional);assert.deepEqual(usageWindow(access),{start,end});assert.equal(sameAccess(access,{...access,subscriptionId:'other'}),false);
 assert.equal((await entitlement(db([row]),'candidate',end)).allowed,false);
 for(const wrong of [{expiresAt:new Date(+end+1)},{captures:[{amount:299}]},{captures:[{billingPeriod:'MONTH',amount:12}]},{captures:[{billingPeriod:'DAY',amount:1}]}])assert.equal((await entitlement(db([{...row,...wrong}]),'candidate',start)).allowed,false);
});
test('a pass counts attempts across midnight and excludes older history',()=>{
 const window={start,end};const rows=[{dispatchedAt:new Date(+start-60000),state:'VERIFIED_SUBMITTED'},{dispatchedAt:new Date(+start+60000),state:'VERIFIED_SUBMITTED',window},{dispatchedAt:new Date(+end-60000),state:'UNCERTAIN',window},{createdAt:new Date(+end-1000),state:'RESERVED',window},{dispatchedAt:new Date(+end-1000),state:'VERIFIED_SUBMITTED'}];
 const u=snapshot({reservations:rows},new Date(+end-500),'Asia/Kolkata',5,2,{start,end});
 assert.equal(u.monthlyAttempted,2);assert.equal(u.monthlyVerified,1);assert.equal(u.monthlyReserved,1);
});
test('matching day order creates exactly one 24-hour subscription and no recurring mandate',async()=>{
 let row={_id:'mongo',id:'order-receipt',userId:'u',planId:'p',billingPeriod:'DAY',testMode:false,currency:'INR',amount:12,status:'PENDING',razorpayOrderId:'order_mock'},sub;
 const e={id:'pay_mock',order_id:'order_mock',status:'captured',captured:true,currency:'INR',amount:1200,amount_refunded:0};
 const o={id:'order_mock',status:'paid',amount:1200,amount_paid:1200,currency:'INR',receipt:row.id};
 assert.equal(matchesLiveCapture({...row,billingPeriod:'MONTH'},e,o),false);
 const pay={updateOne:async(q,u)=>{if(row.status!==q.status)return {modifiedCount:0};row={...row,...u.$set};return {modifiedCount:1}},findById:()=>({lean:async()=>row})};
 const subs={updateOne:async(q,u)=>{if(!sub)sub=u.$setOnInsert;return {modifiedCount:1}}};
 assert.equal(await settleLiveCapture(pay,subs,row,e,o,start),true);assert.equal(sub.billingPeriod,'DAY');assert.equal(+sub.expiresAt,+end);assert.equal(sub.autoRenew,false);
 assert.equal(await settleLiveCapture(pay,subs,row,e,o,new Date(+start+5)),true);assert.equal(+sub.expiresAt,+end);
});
