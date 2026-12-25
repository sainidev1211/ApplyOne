'use strict';
const {randomUUID}=require('node:crypto');
// A fixed Mongo _id makes capacity atomic across workers, not merely per process.
// Expired holders may finish reads but cannot publish past their fenced deadline.
const WORKER_ID='sequential-preparation';
class WorkerLease {
 constructor(connection){this.collection=connection.collection('application_agent_workers');}
 async acquire(userId,leaseMs,now=new Date()){
  const token=randomUUID(),expiresAt=new Date(now.getTime()+leaseMs);
  try{
   const result=await this.collection.updateOne({_id:WORKER_ID,$or:[{expiresAt:{$lte:now}},{expiresAt:{$exists:false}}]},{$set:{token,userId,startedAt:now,expiresAt},$unset:{finishedAt:''}},{upsert:true});
   return result.matchedCount===1||result.upsertedCount===1?{token,expiresAt}:null;
  }catch(e){if(e?.code===11000)return null;throw e;}
 }
 async release(lease,now=new Date()){
  await this.collection.updateOne({_id:WORKER_ID,token:lease.token},{$set:{expiresAt:now,finishedAt:now},$unset:{token:'',userId:''}});
 }
 async status(now=new Date()){
  const row=await this.collection.findOne({_id:WORKER_ID});
  const active=!!row?.token&&row.expiresAt>now;
  return {active,currentUserId:active?row.userId:null,leaseExpiresAt:active?row.expiresAt:null,lastStartedAt:row?.startedAt||null,lastFinishedAt:row?.finishedAt||null};
 }
}
module.exports={WorkerLease,WORKER_ID};
