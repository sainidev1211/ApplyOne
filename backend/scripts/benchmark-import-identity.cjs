'use strict';
// Local, deterministic synthetic board. Compares prior find-based reconciliation to indexed planner only,
// not provider latency, database writes, or production performance.
const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const {normalize,stableId}=require('../src/job-import/provider-core.js');
const {listingIdentity,planImport}=require('../src/job-import/reconcile-core.js');
const source={id:'00000000-0000-4000-8000-000000000001',companyId:'00000000-0000-4000-8000-000000000002',provider:'LEVER',boardUrl:'https://jobs.lever.co/benchmark-only'};
const inputs=normalize(source.provider,Array.from({length:2000},(_,i)=>({id:`job-${i}`,text:`Synthetic listing ${i}`,descriptionPlain:'Synthetic applicant-free benchmark',hostedUrl:`https://jobs.lever.co/benchmark-only/job-${i}`})),source.companyId,source.boardUrl);
// 1800 matches (including legacy IDs) and 200 new posts, reverse order stresses the prior lookup.
const owned=inputs.slice(0,1800).map((j,i)=>({...j,id:i%3===0?j.id:stableId(source.id,source.provider,j.id),importSourceId:source.id})).reverse();
function baseline(){
  const existingIds=new Set(owned.map(j=>j.id));
  return inputs.map(job=>{
    const specificId=stableId(source.id,source.provider,job.id);
    const identity=listingIdentity(source.provider,job.applyUrl);
    const prior=owned.find(j=>identity&&listingIdentity(source.provider,j.sourceUrl||j.applyUrl)===identity);
    return existingIds.has(job.id)?job.id:existingIds.has(specificId)?specificId:prior?.id||specificId;
  });
}
const indexed=()=>planImport(owned,inputs,source).seen;
assert.deepEqual(indexed(),baseline());
// Same synthetic rows, same Node runtime. Alternate order to reduce warm-up asymmetry.
const before=[],after=[];
function measure(fn,arr){const t=performance.now();const result=fn();arr.push(performance.now()-t);assert.equal(result.length,inputs.length);}
for(let i=0;i<7;i++)if(i%2){measure(indexed,after);measure(baseline,before);}else{measure(baseline,before);measure(indexed,after);}
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
console.log(JSON.stringify({node:process.version,inputRows:inputs.length,ownedRows:owned.length,runs:7,baselineMs:before.map(v=>+v.toFixed(2)),indexedMs:after.map(v=>+v.toFixed(2)),medianBaselineMs:+median(before).toFixed(2),medianIndexedMs:+median(after).toFixed(2),lookupOnlyRatio:+(median(before)/median(after)).toFixed(2)},null,2));
