'use strict';
const {enabled: testEnabled,billingPeriod,dayPrices,prices}=require('./test-checkout.js');
const DAY=86400000;
function liveConfigured(env=process.env){
 return env.RAZORPAY_TEST_MODE==='false'&&
   /^rzp_live_[A-Za-z0-9]+$/.test(env.RAZORPAY_KEY_ID||'')&&!!env.RAZORPAY_KEY_SECRET&&!!env.RAZORPAY_WEBHOOK_SECRET;
}
function gatewayMode(env=process.env){return liveConfigured(env)?'LIVE':testEnabled(env)?'TEST':null;}
async function liveReady(connection,env=process.env,now=new Date()){
 if(!liveConfigured(env)||env.ENABLE_NEW_CHECKOUT!=='true'||env.ENABLE_LIVE_CHECKOUT!=='true'||env.APPLYONE_PAID_AUTOMATION_READY!=='true'||env.AGENT_ALLOW_LIVE_SUBMISSIONS!=='true'||env.AGENT_ALLOW_BACKGROUND_SUBMISSIONS!=='true'||env.APPLYONE_AUTOMATION_MODE!=='external')return false;
 try{
  const [worker,control]=await Promise.all([connection.collection('application_agent_headless_worker').findOne({_id:'singleton-cycle'}),connection.collection('application_agent_control').findOne({_id:'global'})]);
  return !!(worker&&worker.mode==='AUTHORIZED_ONLY'&&['RUNNING','COMPLETED'].includes(worker.state)&&worker.heartbeatAt instanceof Date&&now-worker.heartbeatAt<180000&&worker.heartbeatAt<=now&&worker.lastSuccessfulAt instanceof Date&&now-worker.lastSuccessfulAt<600000&&worker.lastSuccessfulAt<=now&&control?.paused===false&&control.dryRun===false);
 }catch{return false;}
}
function matchesLiveCapture(record,entity,order){
 return record?.testMode===false&&typeof record.id==='string'&&typeof record.userId==='string'&&typeof record.planId==='string'&&
   !!billingPeriod(record.billingPeriod)&&Object.values(record.billingPeriod==='DAY'?dayPrices:prices).includes(record.amount)&&record.currency==='INR'&&entity?.status==='captured'&&entity.captured===true&&
   entity.order_id===record.razorpayOrderId&&/^pay_[A-Za-z0-9]+$/.test(entity.id||'')&&entity.amount===record.amount*100&&entity.currency==='INR'&&entity.amount_refunded===0&&
   order?.id===record.razorpayOrderId&&order.status==='paid'&&order.amount===entity.amount&&order.amount_paid===entity.amount&&order.currency==='INR'&&order.receipt===record.id;
}
// A single gateway order is linked to one deterministic subscription ID. A
// staged capture survives process crashes; entitlement only sees SUCCESS after
// durable subscription creation. Retries never extend expiry or resurrect refunds.
async function settleLiveCapture(payments,subscriptions,record,entity,order,now=new Date()){
 if(!matchesLiveCapture(record,entity,order))return false;
 const filter={_id:record._id,testMode:false,razorpayOrderId:order.id};
 await payments.updateOne({...filter,status:'PENDING'},{$set:{status:'CAPTURE_VERIFIED',razorpayPaymentId:entity.id,subscriptionId:record.id,paidAt:now,verifiedAt:now}});
 const current=await payments.findById(record._id).lean();
 if(!current||current.razorpayPaymentId!==entity.id||current.subscriptionId!==record.id)return false;
 if(current.status==='SUCCESS')return true;
 if(current.status!=='CAPTURE_VERIFIED'||!(current.paidAt instanceof Date))return false;
 const period=billingPeriod(current.billingPeriod);if(!period||period!==billingPeriod(record.billingPeriod))return false;
 const start=current.paidAt,expires=new Date(start.getTime()+(period==='DAY'?1:30)*DAY);
 await subscriptions.updateOne({id:record.id,userId:record.userId,planId:record.planId},{$setOnInsert:{id:record.id,userId:record.userId,planId:record.planId,status:'ACTIVE',startDate:start,expiresAt:expires,billingPeriod:period,autoRenew:false}},{upsert:true});
 const written=await payments.updateOne({...filter,status:'CAPTURE_VERIFIED',razorpayPaymentId:entity.id,subscriptionId:record.id},{$set:{status:'SUCCESS'}});
 if(written.modifiedCount===1)return true;
 const latest=await payments.findById(record._id).lean();
 // A refund can win while the capture path is creating the subscription.
 // Repair the subscription after a losing capture write, even if refund
 // processing ran before the subscription existed.
 if(latest?.status==='REFUNDED'&&latest.razorpayPaymentId===entity.id){
  await cancelRefundedSubscription(subscriptions,latest);
  return false;
 }
 return latest?.status==='SUCCESS'&&latest.razorpayPaymentId===entity.id&&latest.subscriptionId===record.id;
}
async function cancelRefundedSubscription(subscriptions,record){
 await subscriptions.updateOne({id:record.subscriptionId||record.id,userId:record.userId,planId:record.planId,status:{$ne:'CANCELLED'}},{$set:{status:'CANCELLED',autoRenew:false,cancelledAt:new Date(),cancellationReason:'Gateway refund'}});
}
async function revokeRefundedCapture(payments,subscriptions,paymentId,orderId){
 if(!/^pay_[A-Za-z0-9]+$/.test(paymentId||'')||!/^order_[A-Za-z0-9]+$/.test(orderId||''))return false;
 // A refund must belong to the same gateway order. Only a pending,
 // not-yet-associated payment can be matched by order alone.
 const record=await payments.findOne({testMode:false,razorpayOrderId:orderId,$or:[{razorpayPaymentId:paymentId},{status:'PENDING',razorpayPaymentId:{$eq:null}}]}).lean();
 if(!record)return false;
 await payments.updateOne({_id:record._id,testMode:false,razorpayOrderId:orderId,status:{$in:['PENDING','CAPTURE_VERIFIED','SUCCESS']},$or:[{razorpayPaymentId:paymentId},{status:'PENDING',razorpayPaymentId:{$eq:null}}]},{$set:{status:'REFUNDED',razorpayPaymentId:paymentId}});
 // Compare-and-set may lose to a different capture. Never revoke that
 // capture's subscription based on a stale pending-order read.
 const current=await payments.findById(record._id).lean();
 if(current?.status!=='REFUNDED'||current.razorpayPaymentId!==paymentId)return false;
 await cancelRefundedSubscription(subscriptions,current);
 return true;
}
module.exports={liveConfigured,gatewayMode,liveReady,matchesLiveCapture,settleLiveCapture,revokeRefundedCapture};
