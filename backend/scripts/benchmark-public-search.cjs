'use strict';
// Real isolated PostgreSQL-compatible query benchmark. Run after test-refresh-sql against controlled rows.
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const {PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg');
const {SearchService}=require('../dist/src/search/search.service.js');
const connectionString=process.env.DATABASE_URL;
if(connectionString!=='postgresql://postgres@127.0.0.1:55432/postgres?connection_limit=1')throw Error('Dedicated isolated local SQL only.');
const p=new PrismaClient({adapter:new PrismaPg({connectionString,max:1})});
const counts={sources:0,items:0,total:0};
const measured={jobImportSource:{findMany:(...a)=>{counts.sources++;return p.jobImportSource.findMany(...a);}},job:{findMany:(...a)=>{counts.items++;return p.job.findMany(...a);},count:(...a)=>{counts.total++;return p.job.count(...a);}}};
const baseline=new SearchService(measured),optimized=new SearchService(measured);
baseline.publicQueries={get:(_key,task)=>task()}; // same implementation, only prior no-coalescing behavior
const call=svc=>svc.liveJobs('Engineering','India','INTERNSHIP','1','Controlled Local SQL','Controlled test domain','REMOTE');
const median=x=>{const sorted=[...x].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)];};
(async()=>{
 await p.$connect();const warm=await call(optimized);assert.equal(warm.total,1,'Controlled fresh SQL fixture required');
 const results={baseline:[],optimized:[]};
 for(let i=0;i<5;i++)for(const kind of i%2?['optimized','baseline']:['baseline','optimized']){
   Object.assign(counts,{sources:0,items:0,total:0});
   const start=performance.now();const rows=await Promise.all(Array.from({length:40},()=>call(kind==='baseline'?baseline:optimized)));
   const elapsed=performance.now()-start;
   assert.ok(rows.every(r=>r.total===warm.total&&JSON.stringify(r.items)===JSON.stringify(warm.items)));
   results[kind].push({ms:elapsed,...counts});
 }
 const b=results.baseline,o=results.optimized;
 console.log(JSON.stringify({concurrentRequests:40,rounds:5,baseline:{medianMs:median(b.map(r=>r.ms)),medianSourceQueries:median(b.map(r=>r.sources)),medianJobQueries:median(b.map(r=>r.items+r.total))},optimized:{medianMs:median(o.map(r=>r.ms)),medianSourceQueries:median(o.map(r=>r.sources)),medianJobQueries:median(o.map(r=>r.items+r.total))},equalReturnedPublicRows:true},null,2));
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>p.$disconnect());
