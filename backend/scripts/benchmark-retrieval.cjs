'use strict';
// Uses only deterministic synthetic job descriptions, roles and skills. No network or private data.
const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const baseline=require('./retrieval-baseline.cjs');
const {createRetriever}=require('../src/agent/retrieval.js');
const vocabulary=['React','JavaScript','Python','PostgreSQL','Kubernetes','AWS','Linux','Redis','HTML','CSS','SQL','Git','Docker','TypeScript','Testing','Node.js','Java','C++','GraphQL','MongoDB','Terraform','Go','API','Observability'];
const jobs=Array.from({length:24},(_,i)=>{
 const skills=Array.from({length:6},(_,k)=>vocabulary[(i+k*3)%vocabulary.length]);
 const description=Array.from({length:42},(_,p)=>`Section ${p+1} synthetic listing for software engineering team ${i+1}. Develop robust application modules and maintain documented workflows. Required capabilities: ${skills.join(' ')}. Collaborate on analysis, testing, integration and deployment. Review the architecture with the team; validate reliability through independent tests.`).join(' ');
 return {title:'Software engineer internship '+(i+1),company:{name:'Synthetic employer '+(i+1)},location:'India',skills,description};
});
const candidates=Array.from({length:12},(_,i)=>({roles:['Software engineer'],skills:Array.from({length:5},(_,k)=>vocabulary[(i+k*2)%vocabulary.length])}));
const cases=[];
for(const settings of candidates)for(const job of jobs){
 const confirmed=new Set(settings.skills);
 const match={matched:job.skills.filter(x=>confirmed.has(x)),missing:job.skills.filter(x=>!confirmed.has(x)),applicationUrl:'https://example.test/'+job.title.replace(/ /g,'-')};
 cases.push([job,settings,match]);
}
const engine=createRetriever();
for(const args of cases)assert.deepEqual(engine.retrieve(...args),baseline.retrieve(...args));
const timings={baseline:[],optimized:[]};
const rounds=7;
function run(label,fn){
 const start=performance.now();
 for(const args of cases)fn(...args);
 timings[label].push(performance.now()-start);
}
for(let i=0;i<rounds;i++){
 // Alternate order to reduce warm-up/system-load bias. Both implementations already exercised for output equality.
 if(i%2){run('optimized',engine.retrieve);run('baseline',baseline.retrieve);}
 else{run('baseline',baseline.retrieve);run('optimized',engine.retrieve);}
}
const median=arr=>[...arr].sort((a,b)=>a-b)[Math.floor(arr.length/2)];
const a=median(timings.baseline),b=median(timings.optimized);
console.log(JSON.stringify({fixture:{publicJobs:jobs.length,syntheticCandidates:candidates.length,casesPerRound:cases.length,rounds,outputEquality:'deepStrictEqual all cases'},mediansMs:{baseline:a,optimized:b},speedup:a/b,medianReductionPct:100*(a-b)/a,allTimingsMs:timings,cache:engine.stats()},null,2));
