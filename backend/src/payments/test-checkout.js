'use strict';
const {createHmac,timingSafeEqual} = require('node:crypto');
const prices=Object.freeze({professional:299,premium:399,elite:499});
const dayPrices=Object.freeze({professional:12,premium:16,elite:20});
const dayAttempts=Object.freeze({professional:2,premium:3,elite:5});
const billingPeriod=value=>value==null||value==='MONTH'?'MONTH':value==='DAY'?'DAY':null;
const clean=v=>typeof v==='string'?v.trim():'';
function enabled(env=process.env){
  return clean(env.ENABLE_NEW_CHECKOUT)==='true' && clean(env.RAZORPAY_TEST_MODE)==='true' &&
    /^rzp_test_[A-Za-z0-9]+$/.test(clean(env.RAZORPAY_KEY_ID)) &&
    !!clean(env.RAZORPAY_KEY_SECRET) && !!clean(env.RAZORPAY_WEBHOOK_SECRET);
}
function amountForPlan(plan,period='MONTH'){
  const price=prices[plan?.slug];
  return plan?.status==='ACTIVE' && plan?.currency==='INR' && Number(plan?.monthlyPrice)===price && price && billingPeriod(period) ? (period==='DAY'?dayPrices[plan.slug]:price)*100 : null;
}
function verifyHmac(secret,body,signature){
  if(!secret||!body||typeof signature!=='string'||! /^[a-f0-9]{64}$/i.test(signature))return false;
  const expected=createHmac('sha256',secret).update(body).digest();
  return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}
function matchesCapture(record,entity){
  return record?.testMode===true && !!entity && entity.status==='captured' && entity.captured===true &&
    entity.order_id===record.razorpayOrderId && /^pay_[A-Za-z0-9]+$/.test(entity.id||'') &&
    Number.isSafeInteger(entity.amount) && entity.amount===Math.round(record.amount*100) &&
    entity.currency===record.currency && record.currency==='INR';
}
async function settleTestCapture(model,record,entity){
  if(!matchesCapture(record,entity))return false;
  if(record.status==='TEST_CAPTURED')return record.razorpayPaymentId===entity.id;
  if(record.status!=='PENDING')return false;
  const update=await model.updateOne({_id:record._id,status:'PENDING',testMode:true,razorpayOrderId:entity.order_id},{
    $set:{status:'TEST_CAPTURED',razorpayPaymentId:entity.id,verifiedAt:new Date(),paidAt:new Date()}
  });
  if(update.modifiedCount===1)return true;
  const current=await model.findById(record._id).lean();
  return current?.status==='TEST_CAPTURED'&&current.razorpayPaymentId===entity.id;
}
module.exports={enabled,amountForPlan,verifyHmac,matchesCapture,settleTestCapture,billingPeriod,dayPrices,dayAttempts,prices};
