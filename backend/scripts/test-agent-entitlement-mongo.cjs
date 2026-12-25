'use strict';
// Dedicated random local database; no credentials, real payment, candidate data or network application.
const assert=require('node:assert/strict'),mongoose=require('mongoose'),{randomUUID}=require('node:crypto');
const {entitlement}=require('../src/agent/entitlement.js');
const {AgentService}=require(process.env.AGENT_TEST_MODULE||'../dist/src/agent/agent.module.js');
(async()=>{
 const cn=await mongoose.createConnection('mongodb://127.0.0.1:27018/applyone_entitlement_fixture_'+randomUUID().replaceAll('-',''),{serverSelectionTimeoutMS:5000}).asPromise();
 try{
 const userId='controlled-fixture',now=new Date(),planId='plan',subId='sub';
 const plan={id:planId,slug:'professional',status:'ACTIVE',currency:'INR',monthlyPrice:299};
 const sub={id:subId,userId,planId,status:'ACTIVE',startDate:new Date(now-60000),expiresAt:new Date(now.getTime()+3600000)};
 const payment={userId,planId,subscriptionId:subId,status:'SUCCESS',testMode:false,currency:'INR',amount:299,paidAt:new Date(now-50000),verifiedAt:new Date(now-40000),razorpayOrderId:'order_ControlledFixture',razorpayPaymentId:'pay_ControlledFixture'};
 const replace=async (name,doc)=>{await cn.collection(name).deleteMany({});if(doc)await cn.collection(name).insertOne({...doc});};
 await replace('plans',plan);await replace('subscriptions',sub);
 const service=new AgentService(cn,{},{});await service.onModuleInit();
 const denied=async()=>assert.equal((await entitlement(cn,userId)).allowed,false);
 await denied(); // admin assignment without payment
 await replace('payments',payment);assert.equal((await entitlement(cn,userId)).allowed,true);
 for(const variant of [{amount:1},{testMode:true},{testMode:undefined},{status:'TEST_CAPTURED'},{status:'REFUNDED'},{verifiedAt:null},{razorpayOrderId:null},{userId:'other'},{subscriptionId:'other'},{planId:'other'},{currency:'USD'}]){
  await replace('payments',{...payment,...variant});await denied();
 }
 await replace('payments',payment);
 for(const variant of [{status:'TRIAL'},{status:'CANCELLED'},{expiresAt:new Date(now-1)},{startDate:new Date(now.getTime()+3600000)}]){
  await replace('subscriptions',{...sub,...variant});await denied();
 }
 await replace('subscriptions',sub);
 await replace('plans',{...plan,status:'INACTIVE'});await denied();await replace('plans',plan);
 assert.equal((await service.get(userId)).entitlement.allowed,true);
 const settings={enabled:true,consent:true,roles:['Engineering'],skills:['React'],locations:[],employmentTypes:['INTERNSHIP'],remoteModes:['REMOTE'],dailyLimit:1};
 await service.save(userId,settings);
 await cn.collection('application_agent_accounts').updateOne({userId},{$set:{tasks:[{key:'fixture',state:'READY_FOR_REVIEW'}]}});
 await replace('payments',{...payment,status:'REFUNDED'});await denied();
 for(const op of [()=>service.save(userId,settings),()=>service.run(userId),()=>service.updateTask(userId,'fixture',{action:'approve'}),()=>service.formAssist(userId,'fixture',{}),()=>service.submitTask(userId,'fixture',{})])await assert.rejects(op,e=>e.status===403);
 const scheduled=await service.run(userId,true);assert.equal(scheduled.runDisposition,'ENTITLEMENT_REQUIRED');
 assert.equal((await service.get(userId)).tasks[0].state,'READY_FOR_REVIEW');
 await service.updateTask(userId,'fixture',{action:'cancel'});
 await service.save(userId,{...settings,enabled:false});
 assert.equal((await service.get(userId)).settings.enabled,false);
 assert.equal((await service.get(userId)).tasks[0].state,'CANCELLED');
 await cn.collection('users').insertOne({_id:userId,role:'USER',isActive:true});
 const free=await service.recordManual(userId,{confirmed:true,company:'Fixture Company',title:'Fixture role'});
 assert.ok(free.tasks.some(t=>t.state==='USER_REPORTED'));
 console.log('PASS actual Mongo paid entitlement: exact verified current capture, missing/test/refunded/wrong amount/user/plan/currency/expiry/trial rejection, guarded mutations and scheduler, free pause/cancel/manual.');
 }finally{await cn.dropDatabase();await cn.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
