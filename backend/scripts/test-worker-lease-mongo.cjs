'use strict';
const assert=require('node:assert/strict'),mongoose=require('mongoose');
const {randomUUID}=require('node:crypto');
const {WorkerLease}=require('../dist/src/agent/worker-lease.js');
const {AgentService}=require('../dist/src/agent/agent.module.js');
const uri=process.env.WORKFLOW_TEST_MONGO_URI;
if(process.env.APPLYONE_CONTROLLED_WORKFLOW_TEST!=='true'||uri!=='mongodb://127.0.0.1:27018')throw Error('Dedicated loopback fixture required.');
(async()=>{
 const url=uri+'/worker_lease_'+randomUUID().replaceAll('-','');
 const a=await mongoose.createConnection(url).asPromise(),b=await mongoose.createConnection(url).asPromise();
 try{
  const first=new WorkerLease(a),second=new WorkerLease(b);
  const concurrent=await Promise.all([first.acquire('fixture-1',600000),second.acquire('fixture-2',600000)]);
  assert.equal(concurrent.filter(Boolean).length,1);
  const holder=concurrent[0]?first:second,other=concurrent[0]?second:first,old=concurrent.find(Boolean);
  assert.equal((await other.status()).active,true);
  assert.equal(await other.acquire('fixture-3',600000),null);
  await a.collection('application_agent_workers').updateOne({_id:'sequential-preparation'},{$set:{expiresAt:new Date(Date.now()-1000)}});
  const newer=await other.acquire('fixture-3',600000);assert.ok(newer);
  await holder.release(old);assert.equal((await other.status()).currentUserId,'fixture-3');
  await other.release(newer);assert.equal((await first.status()).active,false);
  const s1=new AgentService(a,{},{}),s2=new AgentService(b,{},{});
  let release,entered;const locked=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
  s1.runWithLease=async(id,scheduled,deadline)=>{assert.ok(deadline>new Date());entered();await gate;return{id}};
  s2.get=async id=>({id});s2.runWithLease=async()=>{throw Error('Cross-worker overlap')};
  const running=s1.run('fixture-1');await locked;
  assert.equal((await s2.run('fixture-2')).runDisposition,'PROCESS_BUSY');
  release();assert.equal((await running).id,'fixture-1');
  s2.runWithLease=async id=>({id});
  assert.equal((await s2.run('fixture-2')).id,'fixture-2');
  assert.equal((await second.status()).active,false);
  console.log('PASS actual two Mongo connections: one atomic global worker, expired lease recovery, stale release fencing, scheduled/manual service capacity shared.');
 }finally{await a.dropDatabase();await Promise.all([a.close(),b.close()]);}
})().catch(err=>{console.error(err);process.exitCode=1});
