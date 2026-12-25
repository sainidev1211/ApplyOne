'use strict';
const { amountForPlan,billingPeriod,dayAttempts } = require('../payments/test-checkout.js');
const PLAN_LIMITS=Object.freeze({professional:{dailyMatches:10,monthlyApplications:60},premium:{dailyMatches:15,monthlyApplications:100},elite:{dailyMatches:25,monthlyApplications:150}});
const DENIED = Object.freeze({allowed:false, reason:'PAID_SUBSCRIPTION_REQUIRED'});
// Only a current active subscription linked to a verified, captured, non-test
// provider payment of the exact advertised plan price qualifies. An admin
// assignment, trial, pending order, test capture, or missing proof never grants.
async function entitlement(connection, userId, now = new Date(), options={}) {
  try {
    const rows = await connection.collection('subscriptions').aggregate([
      {$match:{userId,status:'ACTIVE',startDate:{$type:'date',$lte:now},expiresAt:{$type:'date',$gt:now}}},
      {$lookup:{from:'plans',localField:'planId',foreignField:'id',as:'plans'}},
      {$lookup:{from:'payments',let:{sid:'$id',pid:'$planId'},pipeline:[
        {$match:{userId,status:'SUCCESS',testMode:false,currency:'INR',paidAt:{$type:'date',$lte:now},verifiedAt:{$type:'date',$lte:now},
          razorpayOrderId:{$type:'string',$regex:'^order_[A-Za-z0-9]+$'},razorpayPaymentId:{$type:'string',$regex:'^pay_[A-Za-z0-9]+$'},
          $expr:{$and:[{$eq:['$subscriptionId','$$sid']},{$eq:['$planId','$$pid']},{$gte:['$verifiedAt','$paidAt']}]}}},
        {$project:{_id:0,amount:1,billingPeriod:1}}
      ],as:'captures'}},
      {$project:{_id:0,id:1,startDate:1,expiresAt:1,billingPeriod:1,serviceTier:1,plans:1,captures:1}}
    ]).toArray();
    const eligible=rows.flatMap(row=>{
      const period=billingPeriod(row.billingPeriod),plan=row.plans?.[0],slug=plan?.slug;
      if(!period||row.plans?.length!==1||!PLAN_LIMITS[slug]||amountForPlan(plan,period)===null)return [];
      if(period==='DAY'&&(!row.id||!(row.startDate instanceof Date)||!(row.expiresAt instanceof Date)||row.expiresAt-row.startDate!==86400000||row.startDate>now||row.expiresAt<=now))return [];
      if(!row.captures.some(p=>billingPeriod(p.billingPeriod)===period&&typeof p.amount==='number'&&p.amount*100===amountForPlan(plan,period)))return [];
      const tiers=['professional','premium','elite'],requested=options.ignoreServiceTier===true?slug:(row.serviceTier||slug);
      // Administrative restrictions may reduce service access, but cannot upgrade
      // the purchased tier, change payment evidence, extend time or grant free paid access.
      if(requested==='free')return [];
      const effective=tiers.includes(requested)&&tiers.indexOf(requested)<=tiers.indexOf(slug)?requested:slug;
      if(row.billingPeriod==='MONTH'&&row.startDate instanceof Date&&row.expiresAt instanceof Date&&row.expiresAt-row.startDate!==30*86400000)return [];
      const limits={...PLAN_LIMITS[effective],...(period==='DAY'?{monthlyApplications:dayAttempts[effective]}:{})};
      return [{allowed:true,reason:'ACTIVE_PAID_SUBSCRIPTION',planSlug:effective,purchasedPlanSlug:slug,billingPeriod:period,subscriptionId:row.id,startsAt:row.startDate,expiresAt:row.expiresAt,limits}];
    });
    return eligible.sort((a,b)=>b.limits.monthlyApplications-a.limits.monthlyApplications)[0]||{...DENIED};
  } catch {
    return {allowed:false,reason:'ENTITLEMENT_UNAVAILABLE'};
  }
}
function usageWindow(access){return access?.billingPeriod==='DAY'?{start:access.startsAt,end:access.expiresAt}:undefined;}
function sameAccess(a,b){return !!a?.allowed&&!!b?.allowed&&a.planSlug===b.planSlug&&a.subscriptionId===b.subscriptionId&&a.billingPeriod===b.billingPeriod;}
module.exports={entitlement,PLAN_LIMITS,usageWindow,sameAccess};
