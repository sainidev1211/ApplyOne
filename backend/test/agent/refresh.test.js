'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const load=Module._load;
let JobImportService;
try{
  Module._load=function(request,...args){
    if(request==='../database/prisma.service.js')return {PrismaService:class {}};
    return load.call(this,request,...args);
  };
  ({JobImportService}=require('../../src/job-import/job-import.service.js'));
} finally {Module._load=load;}
const {normalize,fetchBoard,stableId}=require('../../src/job-import/provider-core.js');
const companyId='company';
const source={id:'source-a',companyId,boardUrl:'https://jobs.lever.co/example',provider:'LEVER',isActive:true,lastRunAt:null,lastSuccessAt:null,nextRunAt:null,lastStatus:null,leaseUntil:null,leaseToken:null,failureCount:0};
const row=id=>({id,text:'Engineering Intern',hostedUrl:'https://jobs.lever.co/example/'+id});
const snapshot=ids=>normalize('LEVER',ids.map(row),companyId,source.boardUrl);
function eq(v,r){
  if(r instanceof Date)return v instanceof Date&&v.getTime()===r.getTime();
  if(r&&typeof r==='object'&&!(r instanceof Date)&&!Array.isArray(r)){
    if('in'in r&& !r.in.includes(v))return false;
    if('notIn'in r&&r.notIn.includes(v))return false;
    if('not'in r&&v===r.not)return false;
    if('gt'in r&&!(v>r.gt))return false;
    if('lte'in r&&!(v<=r.lte))return false;
    return true;
  }
  return v===r;
}
function match(x,w={}){
  return Object.entries(w).every(([k,v])=>k==='AND'?v.every(a=>match(x,a)):k==='OR'?v.some(a=>match(x,a)):eq(x[k]??null,v));
}
function memory(){
  let state={sources:[structuredClone(source)],jobs:[],logs:[]};
  let writes=[];let stamp=0;
  const touch=x=>{x.updatedAt=new Date(++stamp);};
  let fault=null;
  const table=(key)=>({
    async findUnique({where}){return structuredClone(state[key].find(x=>match(x,where))||null)},
    async findMany({where={},take}){return structuredClone(state[key].filter(x=>match(x,where)).slice(0,take||Infinity))},
    async updateMany({where,data}){let count=0;for(const x of state[key])if(match(x,where)){Object.assign(x,structuredClone(data));if(key==='jobs')touch(x);count++;}if(key==='jobs'){writes.push({method:'updateMany',where,data,count});if(fault?.(where,data))return {count:Math.max(0,count-1)};}return {count}},
    async create({data}){if(data.id&&state[key].some(x=>x.id===data.id))throw Error('duplicate');const x=structuredClone(data);if(key==='jobs')touch(x);state[key].push(x);return x;},
    async createMany({data}){for(const entry of data){if(entry.id&&state[key].some(x=>x.id===entry.id))throw Error('duplicate');const x=structuredClone(entry);if(key==='jobs')touch(x);state[key].push(x);}writes.push({method:'createMany',count:data.length});return {count:data.length};}
  });
  const db={jobImportSource:table('sources'),job:table('jobs'),jobImportLog:table('logs'),async $transaction(fn){const backup=structuredClone(state);try{return await fn(db)}catch(e){state=backup;throw e;}}};
  return {db,get state(){return state;},get writes(){return writes;},resetWrites(){writes=[]},setFault(fn){fault=fn}};
}
test('malformed/foreign/duplicate/partial snapshots are rejected',async()=>{
  for(const payload of [[row('a'),{id:'b',text:'bad'}],[row('a'),row('a')],[{...row('a'),hostedUrl:'https://jobs.lever.co/another/a'}]]){
    assert.throws(()=>normalize('LEVER',payload,companyId,source.boardUrl));
  }
  assert.throws(()=>normalize('GREENHOUSE',{jobs:[],meta:{total:2}},companyId,'https://job-boards.greenhouse.io/example'));
  await assert.rejects(()=>fetchBoard('LEVER',source.boardUrl,companyId,async()=>({ok:true,status:206,text:async()=>JSON.stringify([])})));
});
test('complete snapshots adopt only own legacy rows, dedup, close and reopen after refresh; failed fetch cannot close',async()=>{
  const m=memory();
  const old=snapshot(['old'])[0];m.state.jobs.push({...old,importSourceId:null,status:'ACTIVE',updatedAt:new Date(0)});
  m.state.jobs.push({...old,id:'other-board',importSourceId:null,sourceUrl:'https://jobs.lever.co/other/old',applyUrl:'https://jobs.lever.co/other/old',status:'ACTIVE'});
  let now=new Date('2026-01-01T00:00:00Z'),ids=['old','new'],fail=false,calls=0;
  const service=new JobImportService(m.db,async()=>{calls++;if(fail)throw Error('ATS provider returned 500');return snapshot(ids)},()=>now);
  let r=await service.importJobs(source.id);
  assert.deepEqual([r.status,r.jobsAdded,r.jobsUpdated,r.jobsClosed],['SUCCESS',1,1,0]);
  const id=m.state.jobs.find(j=>j.importSourceId===source.id&&j.id!==old.id).id;
  assert.equal(m.state.jobs.find(j=>j.id===old.id).importSourceId,source.id);
  assert.equal(m.state.jobs.find(j=>j.id==='other-board').importSourceId,null);
  assert.equal((await service.importJobs(source.id)).status,'SKIPPED');assert.equal(calls,1);
  now=new Date(now.getTime()+6*3600000);ids=['new'];
  r=await service.importJobs(source.id,false);
  assert.deepEqual([r.jobsAdded,r.jobsUpdated,r.jobsClosed],[0,1,1]);
  assert.equal(m.state.jobs.find(j=>j.id===old.id).status,'CLOSED');
  assert.equal(m.state.jobs.find(j=>j.id===id).status,'ACTIVE');
  now=new Date(now.getTime()+6*3600000);fail=true;
  r=await service.importJobs(source.id,false);
  assert.equal(r.status,'FAILED');assert.equal(m.state.jobs.find(j=>j.id===id).status,'ACTIVE');
  assert.equal(m.state.sources[0].failureCount,1);
  assert.equal((await service.importJobs(source.id)).status,'SKIPPED');
  now=new Date(now.getTime()+11*60000);ids=['old','new'];fail=false;
  r=await service.importJobs(source.id,false);
  assert.equal(r.jobsAdded,0);assert.equal(m.state.jobs.find(j=>j.id===old.id).status,'ACTIVE');
  assert.equal(m.state.sources[0].failureCount,0);assert.equal(m.state.jobs.find(j=>j.id==='other-board').status,'ACTIVE');
});
test('lease fences competing workers and expired work cannot reconcile',async()=>{
  const m=memory();let now=new Date('2026-01-01T00:00:00Z'),unblock;
  const pending=new Promise(resolve=>{unblock=resolve});
  const first=new JobImportService(m.db,async()=>{await pending;return snapshot(['old'])},()=>now);
  const later=new JobImportService(m.db,async()=>snapshot(['new']),()=>now);
  const started=first.importJobs(source.id);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await later.importJobs(source.id)).status,'SKIPPED');
  now=new Date(now.getTime()+11*60000);
  assert.equal((await later.importJobs(source.id)).status,'SUCCESS');
  unblock();assert.equal((await started).status,'FAILED');
  assert.equal(m.state.jobs.length,1);assert.match(m.state.jobs[0].applyUrl,/new$/);
  assert.equal(m.state.sources[0].lastStatus,'SUCCESS');
});
test('batches insert and unchanged refresh, reports changed/unchanged counts and reopens a listing',async()=>{
  const m=memory();let now=new Date('2026-01-01T00:00:00Z');
  let rows=snapshot(Array.from({length:405},(_,i)=>'row-'+i));
  const service=new JobImportService(m.db,async()=>structuredClone(rows),()=>now);
  const r=await service.importJobs(source.id);
  assert.equal(r.jobsAdded,405);assert.equal(r.jobsChanged,0);assert.equal(r.jobsUnchanged,0);
  assert.deepEqual(m.writes.filter(w=>w.method==='createMany').map(w=>w.count),[200,200,5]);
  assert.equal(m.state.jobs.length,405);
  now=new Date(now.getTime()+6*3600000);m.resetWrites();
  // An admin edit must be detected from actual stored content, not a stale digest.
  m.state.jobs.find(j=>j.applyUrl.endsWith('/row-3')).title='Admin edit';
  const changed=rows.find(j=>j.applyUrl.endsWith('/row-4'));changed.description='New employer description';
  m.state.jobs.find(j=>j.applyUrl.endsWith('/row-5')).status='CLOSED';
  const again=await service.importJobs(source.id,false);
  assert.deepEqual([again.status,again.jobsAdded,again.jobsUpdated,again.jobsChanged,again.jobsUnchanged,again.jobsClosed],['SUCCESS',0,405,2,403,0]);
  assert.equal(m.writes.filter(w=>w.method==='updateMany'&&w.where.OR).length,3);
  assert.equal(m.writes.filter(w=>w.method==='updateMany'&&w.where.updatedAt).length,2);
  assert.equal(m.state.jobs.find(j=>j.applyUrl.endsWith('/row-3')).title,'Engineering Intern');
  assert.equal(m.state.jobs.find(j=>j.applyUrl.endsWith('/row-4')).description,'New employer description');
  assert.equal(m.state.jobs.find(j=>j.applyUrl.endsWith('/row-5')).status,'ACTIVE');
  assert.ok(m.state.jobs.every(j=>j.lastSeenAt.getTime()===now.getTime()));
});
test('failed unchanged refresh or another source ID collision rolls back inserts and never closes jobs',async()=>{
  const m=memory();let now=new Date('2026-01-01T00:00:00Z'),rows=snapshot(['unchanged','old']);
  const service=new JobImportService(m.db,async()=>structuredClone(rows),()=>now);
  assert.equal((await service.importJobs(source.id)).status,'SUCCESS');
  const previous=structuredClone(m.state.jobs);now=new Date(now.getTime()+6*3600000);
  rows=snapshot(['unchanged','new']);m.setFault(where=>Boolean(where.OR));
  assert.equal((await service.importJobs(source.id,false)).status,'FAILED');
  assert.deepEqual(m.state.jobs,previous);
  m.setFault(null);now=new Date(now.getTime()+11*60000);
  const fromAnother=rows.find(j=>j.applyUrl.endsWith('/new'));
  m.state.jobs.push({...fromAnother,id:stableId(source.id,source.provider,fromAnother.id),importSourceId:'another-source',updatedAt:new Date(0),status:'ACTIVE'});
  const beforeCollision=structuredClone(m.state.jobs);
  assert.equal((await service.importJobs(source.id,false)).status,'FAILED');
  assert.deepEqual(m.state.jobs,beforeCollision);
});
test('duplicate normalized identity rejects the entire snapshot before reconciliation',async()=>{
  const m=memory();let now=new Date('2026-01-01T00:00:00Z'),rows=snapshot(['old','keep']);
  const service=new JobImportService(m.db,async()=>structuredClone(rows),()=>now);
  assert.equal((await service.importJobs(source.id)).status,'SUCCESS');
  const previous=structuredClone(m.state.jobs);now=new Date(now.getTime()+6*3600000);
  rows=snapshot(['keep']);rows.push(structuredClone(rows[0]));
  assert.equal((await service.importJobs(source.id,false)).status,'FAILED');
  assert.deepEqual(m.state.jobs,previous);
});

test('process-local import cap admits at most two different sources and rejects duplicate concurrent requests honestly',async()=>{const service=new JobImportService({jobImportSource:{findUnique:async()=>({id:'x',isActive:true,nextRunAt:null})}});let peak=0,active=0;const releases=[];service.importWithLease=async()=>{active++;peak=Math.max(peak,active);await new Promise(r=>releases.push(r));active--;return {status:'SUCCESS'};};const a=service.importJobs('a'),b=service.importJobs('b');const duplicate=await service.importJobs('a'),full=await service.importJobs('c');assert.equal(duplicate.status,'SKIPPED');assert.equal(full.status,'SKIPPED');assert.equal(peak,2);releases.forEach(r=>r());await Promise.all([a,b]);assert.equal(service.activeSources.size,0);});
