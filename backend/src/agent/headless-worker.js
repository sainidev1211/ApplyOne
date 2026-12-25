'use strict';
const {randomUUID}=require('node:crypto');
const COLLECTION='application_agent_headless_worker',ID='singleton-cycle';
const LEASE_MS=120000, HEARTBEAT_MS=20000;
const safeResult=v=>{
 if(!v||typeof v!=='object')return {};
 return Object.fromEntries(Object.entries(v).filter(([k,x])=>['status','due','processed','deferred','failed','sources','successful','skipped'].includes(k)&&(typeof x==='number'&&Number.isSafeInteger(x)&&x>=0||k==='status'&&typeof x==='string'&&/^[A-Z_]{1,40}$/.test(x))));
};
class HeadlessWorker {
 constructor(connection,{imports,agent,sheets,clock=()=>new Date(),leaseMs=LEASE_MS,heartbeatMs=HEARTBEAT_MS}){
  this.store=connection.collection(COLLECTION);this.imports=imports;this.agent=agent;this.sheets=sheets;
  this.clock=clock;this.leaseMs=leaseMs;this.heartbeatMs=heartbeatMs;this.stopping=false;this.running=false;
 }
 requestStop(){this.stopping=true;}
 async acquire(){
  const now=this.clock(),token=randomUUID(),cycleId=randomUUID();
  try{
   const r=await this.store.updateOne({_id:ID,$or:[{expiresAt:{$lte:now}},{expiresAt:{$exists:false}}]},
    {$set:{token,cycleId,state:'RUNNING',phase:'STARTING',startedAt:now,heartbeatAt:now,expiresAt:new Date(now.getTime()+this.leaseMs),phases:[],mode:process.env.AGENT_ALLOW_LIVE_SUBMISSIONS==='true'&&process.env.AGENT_ALLOW_BACKGROUND_SUBMISSIONS==='true'?'AUTHORIZED_ONLY':'DRY_RUN'},$unset:{finishedAt:''},$inc:{cycles:1}},{upsert:true});
   return r.matchedCount===1||r.upsertedCount===1?{token,cycleId}:null;
  }catch(e){if(e?.code===11000)return null;throw e;}
 }
 async status(){
  const row=await this.store.findOne({_id:ID},{projection:{_id:0,token:0}});
  if(!row)return {state:'NOT_STARTED',active:false};
  const active=row.state==='RUNNING'&&row.expiresAt>this.clock();
  return {...row,state:row.state==='RUNNING'&&!active?'EXPIRED':row.state,active};
 }
 async cycle(){
  if(this.running||this.stopping)return {state:'BUSY_OR_STOPPED'};
  this.running=true;
  let lease,timer,renewing=false,lost=false,failures=0;
  try{
   lease=await this.acquire();if(!lease)return {state:'BUSY'};
   const guard=()=>({_id:ID,token:lease.token,expiresAt:{$gt:this.clock()}});
   const heartbeat=async()=>{
    if(renewing||lost)return;renewing=true;
    try{const now=this.clock();const r=await this.store.updateOne(guard(),{$set:{heartbeatAt:now,expiresAt:new Date(now.getTime()+this.leaseMs)}});if(!r.matchedCount)lost=true;}catch{lost=true;}finally{renewing=false;}
   };
   timer=setInterval(()=>void heartbeat(),this.heartbeatMs);timer.unref();
   const canContinue=()=>!lost&&!this.stopping;
   for(const [name,fn] of [['DISCOVERY',()=>this.imports.runDueSources()],['APPLICATIONS',()=>this.agent.tick({shouldContinue:canContinue})],['REPORTING',()=>this.sheets.reconcile()]]){
    if(!canContinue())break;
    const began=this.clock(),phase=await this.store.updateOne(guard(),{$set:{phase:name}});if(!phase.matchedCount){lost=true;break;}
    let result,status;
    try{result=safeResult(await fn());status=result.status==='PARTIAL'||result.status==='RETRY_PENDING'?'PARTIAL':'COMPLETED';if(status==='PARTIAL')failures++;}
    catch{result={};status='FAILED';failures++;}
    if(lost)break;
    const written=await this.store.updateOne(guard(),{$push:{phases:{name,status,startedAt:began,finishedAt:this.clock(),result}}});
    if(!written.matchedCount){lost=true;break;}
   }
   const now=this.clock(),state=lost?'LEASE_LOST':this.stopping?'STOPPED':failures?'PARTIAL':'COMPLETED';
   // Token and live deadline fence a stale process from overwriting a newer cycle.
   const done=await this.store.updateOne(guard(),{$set:{state,phase:'IDLE',heartbeatAt:now,finishedAt:now,expiresAt:now,...(state==='COMPLETED'?{lastSuccessfulAt:now}:{})},$unset:{token:''},...(failures?{$inc:{failedPhases:failures}}:{})});
   if(!done.matchedCount)return {state:'LEASE_LOST'};
   return {state,cycleId:lease.cycleId,failedPhases:failures};
  }finally{if(timer)clearInterval(timer);this.running=false;}
 }
}
module.exports={HeadlessWorker,COLLECTION,ID};
