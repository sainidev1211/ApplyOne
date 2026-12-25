'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runBounded,AGENT_CONCURRENCY,failureBackoffMs}=require('../../src/agent/agent-core.js');
const {AgentService}=require(process.env.AGENT_TEST_MODULE||'../../dist/src/agent/agent.module.js');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
test('bounded preparation dispatch visits all jobs despite a rejected job and lowers synthetic peak concurrency',async()=>{
  const jobs=Array.from({length:10},(_,i)=>i);
  async function measure(bounded){
    let peak=0,active=0;const seen=[];
    const started=performance.now();
    const handler=async(i)=>{active++;peak=Math.max(peak,active);seen.push(i);await delay(15);active--;if(i===3)throw Error('controlled rejection');};
    if(bounded)await runBounded(jobs,AGENT_CONCURRENCY,handler);
    else await Promise.allSettled(jobs.map(handler));
    return {peak,elapsed:Math.round(performance.now()-started),seen};
  }
  const baseline=await measure(false),bounded=await measure(true);
  assert.equal(baseline.peak,10);assert.equal(bounded.peak,1);
  assert.deepEqual(bounded.seen,jobs);
  console.log('Delayed 10-task fixture: prior peak='+baseline.peak+', bounded peak='+bounded.peak+'; elapsed '+baseline.elapsed+'ms vs '+bounded.elapsed+'ms (backpressure, not a speed-up claim).');
});
const get=(obj,path)=>path.split('.').reduce((o,k)=>o?.[k],obj);
const set=(obj,path,value)=>{const parts=path.split('.'),tail=parts.pop(),dst=parts.reduce((o,k)=>o[k],obj);dst[tail]=structuredClone(value);};
const unset=(obj,path)=>{const parts=path.split('.'),tail=parts.pop();delete parts.reduce((o,k)=>o[k],obj)[tail];};
const matches=(doc,q)=>!!doc&&Object.entries(q).every(([k,v])=>k==='$and'?v.every(o=>matches(doc,o)):k==='$or'?v.some(o=>matches(doc,o)):v&&typeof v==='object'&&'$lte'in v?get(doc,k)<=v.$lte:v&&typeof v==='object'&&'$gt'in v?get(doc,k)>v.$gt:v&&typeof v==='object'&&'$ne'in v?get(doc,k)!==v.$ne:v&&typeof v==='object'&&'$exists'in v?(get(doc,k)!==undefined)===v.$exists:get(doc,k)===v);
function fixture(){
  const doc={userId:'fixture-user',settings:{enabled:true,consent:true,roles:['Engineering'],skills:['React'],locations:[],employmentTypes:['INTERNSHIP'],remoteModes:['REMOTE'],dailyLimit:1},tasks:[],revision:0,nextRunAt:new Date(Date.now()-1000),day:new Date().toISOString().slice(0,10),count:0};
  const profile={_id:doc.userId,role:'USER',isActive:true,fullName:'Fixture Candidate',email:'fixture@example.test',phone:'5550000000',resumes:[],dashboardData:{applications:[]}};
  const change=u=>{for(const[k,v]of Object.entries(u.$push||{})){doc[k]=[...(doc[k]||[]),...(v.$each||[v])].slice(v.$slice||0);}for(const[k,v]of Object.entries(u.$set||{}))set(doc,k,v);for(const k of Object.keys(u.$unset||{}))unset(doc,k);for(const[k,v]of Object.entries(u.$inc||{}))set(doc,k,(get(doc,k)||0)+v);};
  let loseAck=false;
  const accounts={createIndex:async()=>{},findOne:async(q)=>matches(doc,q)?structuredClone(doc):null,findOneAndUpdate:async(q,u,o)=>{if(!matches(doc,q))return null;const before=structuredClone(doc);change(u);return o.returnDocument==='before'?before:structuredClone(doc);},updateOne:async(q,u)=>{if(!matches(doc,q))return{matchedCount:0};change(u);if(loseAck&&u.$set?.pipeline?.status==='SUCCESS'){loseAck=false;throw Error('controlled lost acknowledgement');}return{matchedCount:1};}};
  let queries=0,fail=true,revise=false;
  const createService=()=>{const svc=new AgentService({collection:n=>n==='application_agent_terminal_history'?{find:()=>({sort(){return this},limit(){return this},toArray:async()=>[]})}:n==='users'?{findOne:async()=>profile}:accounts},{jobImportSource:{findMany:async()=>{queries++;if(fail)throw Error('SQL fixture failure');if(revise)doc.revision++;return [{id:'controlled'}];}},job:{findMany:async()=>[]}}, {loadCurrentProfile:async()=>null});svc.workerLease={acquire:async()=>({expiresAt:new Date(Date.now()+600000)}),release:async()=>{}};svc.getEntitlement=async()=>({allowed:true,reason:"FIXTURE",limits:{dailyMatches:10,monthlyApplications:60}});return svc;};
  return{service:createService(),restart:createService,doc,get queries(){return queries},set fail(v){fail=v},set revise(v){revise=v},set loseAck(v){loseAck=v}};
}
test('durable retries and manual cooldown survive a service restart and expired lease recovery',async()=>{
  const f=fixture();
  let result=await f.service.run('fixture-user');
  assert.equal(result.pipeline.status,'RETRY_SCHEDULED');assert.equal(result.scheduler.consecutiveFailures,1);
  assert.ok(new Date(result.scheduler.retryNotBefore)-Date.now()>110000);
  result=await f.service.run('fixture-user');
  assert.equal(result.runDisposition,'NOT_DUE_OR_COOLDOWN');assert.equal(f.queries,1);
  // Reschedule the fixture's clock state, not production. The retry floor survives new process state.
  f.doc.lastRunAt=new Date(Date.now()-61000);
  const restarted=f.restart();
  result=await restarted.run('fixture-user');assert.equal(result.runDisposition,'NOT_DUE_OR_COOLDOWN');
  f.doc.retryNotBefore=new Date(Date.now()-1000);f.doc.lease='abandoned';f.doc.leaseUntil=new Date(Date.now()-1);
  result=await restarted.run('fixture-user');assert.equal(result.scheduler.recoveredRuns,1);assert.equal(result.scheduler.consecutiveFailures,2);
  assert.ok(new Date(result.scheduler.retryNotBefore)-Date.now()>230000);
  f.doc.lastRunAt=new Date(Date.now()-61000);f.doc.retryNotBefore=new Date(Date.now()-1000);f.fail=false;
  result=await restarted.run('fixture-user');assert.equal(result.pipeline.status,'SUCCESS');assert.equal(result.scheduler.consecutiveFailures,0);assert.equal(result.scheduler.runAttempts,3);
  assert.equal(result.scheduler.retryNotBefore,null);
  assert.equal(failureBackoffMs(30),3600000);
});
test('revision change during a job query fences stale queue and pipeline write',async()=>{
  const f=fixture();f.fail=false;f.revise=true;
  const result=await f.service.run('fixture-user');
  assert.equal(result.pipeline.status,'SUPERSEDED');
  assert.equal(result.pipeline.stages.some(s=>s.name==='QUEUE_PERSISTED'),false);
  assert.deepEqual(result.tasks,[]);assert.equal(f.doc.lease,undefined);
});
test('manual and scheduled calls share bounded process capacity; duplicate account coalesces',async()=>{
  const docs=Array.from({length:10},(_,i)=>({userId:'user-'+i}));let scans=0;
  const service=new AgentService({collection:()=>({find:()=>{scans++;return{sort(){return this},limit(){return this},toArray:async()=>docs};}})}, {}, {});
  let active=0,peak=0;const visits=[];
  service.taskArchive={move:async()=>0};
  service.workerLease={acquire:async()=>({expiresAt:new Date(Date.now()+600000)}),release:async()=>{}};
  service.runWithLease=async(id)=>{active++;peak=Math.max(peak,active);visits.push(id);await delay(20);active--;return{id}};
  service.get=async(id)=>({id});
  service.getControl=async()=>({paused:false,dryRun:true,timezone:'Asia/Kolkata',dailySubmitLimit:5});
  const tick=service.tick();await delay(5);
  const duplicate=service.run('user-0');
  const busy=await service.run('manual-extra');assert.equal(busy.runDisposition,'PROCESS_BUSY');
  await service.tick();assert.equal(scans,1);
  await tick;assert.equal((await duplicate).id,'user-0');
  assert.equal(peak,1);assert.equal(visits.filter(x=>x==='user-0').length,1);assert.equal(visits.length,10);
  assert.equal(service.activeRuns.size,0);assert.equal(service.tickRunning,false);
});

test('successful persisted run is not relabeled superseded when acknowledgement is lost',async()=>{
  const f=fixture();f.fail=false;f.loseAck=true;
  const result=await f.service.run('fixture-user');
  assert.equal(result.pipeline.status,'SUCCESS');
  assert.equal(result.pipeline.stages.some(s=>s.name==='QUEUE_PERSISTED'),true);
  assert.equal(result.scheduler.retryNotBefore,null);
});
