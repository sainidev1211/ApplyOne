'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {retrieve}=require('../../src/agent/retrieval.js');
test('real sparse retrieval ranks matching role evidence and generates only confirmed facts',()=>{
 const result=retrieve({title:'Software Engineer Intern',company:{name:'Test Company'},description:'React JavaScript frontend development. Corporate accounting taxes. Kubernetes required.',skills:['React','Kubernetes']},{roles:['Software Engineer'],skills:['React','JavaScript']},{matched:['React'],missing:['Kubernetes'],applicationUrl:'https://example.test/job'});
 assert.ok(result.rankScore>0);
 assert.match(result.summary,/confirmed listed skills match: React/);
 assert.match(result.summary,/not yet confirmed in your preferences: Kubernetes/);
 assert.ok(result.sources.some(x=>x.text.includes('React')&&x.source==='Job description'));
 assert.ok(result.sources.filter(x=>x.source.startsWith('Job')).every(x=>x.url==='https://example.test/job'));
 assert.ok(!result.summary.includes('expert'));
});
const {createRetriever}=require('../../src/agent/retrieval.js');
// Source-only evidence semantics intentionally changed; compare against the same
// current implementation with caching disabled, not the historic baseline.
const baseline=createRetriever({maxEntries:0});
const syntheticJob=(desc='React testing. SQL backend data migrations.')=>({title:'Software Engineer',company:{name:'Example'},location:'India',skills:['React','SQL'],description:desc});
const syntheticMatch={matched:['React'],missing:['SQL'],applicationUrl:'https://example.test/job'};
const preference={roles:['Engineer'],skills:['React']};
test('candidate-specific scores and extractive sources exactly match uncached baseline; no preference leakage',()=>{
 const engine=createRetriever();
 const job=syntheticJob();
 const privateA={roles:['Engineer'],skills:['React','CandidateALabel']};
 const privateB={roles:['Engineer'],skills:['SQL','CandidateBLabel']};
 for(const settings of [privateA,privateB,{roles:['Unrelated'],skills:[]},{roles:[],skills:[]},privateA])
   assert.deepEqual(engine.retrieve(job,settings,syntheticMatch),baseline.retrieve(job,settings,syntheticMatch));
 const result=engine.retrieve(job,privateB,syntheticMatch);
 assert.ok(!JSON.stringify(result).includes('CandidateALabel'));
 assert.equal(engine.stats().size,1);
 assert.equal(engine.stats().misses,1);
 assert.equal(engine.stats().hits,5);
});
test('listing changes are fingerprinted; updated content cannot return stale evidence',()=>{
 const engine=createRetriever();
 const first=syntheticJob('React testing. SQL backend data migrations.');
 const second={...first,description:'React accessibility development. Kubernetes infrastructure.'};
 assert.deepEqual(engine.retrieve(first,preference,syntheticMatch),baseline.retrieve(first,preference,syntheticMatch));
 const result=engine.retrieve(second,preference,syntheticMatch);
 assert.deepEqual(result,baseline.retrieve(second,preference,syntheticMatch));
 assert.ok(!JSON.stringify(result.sources).includes('data migrations'));
 assert.equal(engine.stats().misses,2);
});
test('bounded LRU and fixed expiration, with no stale value after expiry',()=>{
 let now=0;
 const engine=createRetriever({maxEntries:2,ttlMs:1000,clock:()=>now});
 const [a,b,c]=['Alpha','Beta','Gamma'].map(x=>syntheticJob(x));
 for(const job of [a,b,a,c,b])engine.retrieve(job,preference,syntheticMatch);
 assert.equal(engine.stats().size,2);assert.equal(engine.stats().evictions,2);
 now=1001;
 engine.retrieve(c,preference,syntheticMatch);
 assert.equal(engine.stats().expirations,1);
 assert.equal(engine.stats().misses,5);
 assert.ok(engine.stats().size<=2);
});
test('unknown query abstains from job evidence; private skill only is not a job match',()=>{
 const engine=createRetriever();
 const result=engine.retrieve(syntheticJob(),{roles:['Unknownxyz'],skills:['Unmatchedxyz']},{matched:[],missing:['React'],applicationUrl:'https://example.test/job'});
 assert.equal(result.rankScore,0);
 assert.ok(!result.sources.some(x=>x.source.startsWith('Job')));
 assert.match(result.summary,/No recognized skill mentions to compare/);
});
test('same public content at another posting never leaks first posting URL',()=>{
 const engine=createRetriever();
 const job=syntheticJob();
 const first=engine.retrieve(job,preference,{...syntheticMatch,applicationUrl:'https://example.test/first'});
 const second=engine.retrieve(job,preference,{...syntheticMatch,applicationUrl:'https://example.test/second'});
 assert.ok(first.sources.some(x=>x.url==='https://example.test/first'));
 assert.ok(second.sources.some(x=>x.url==='https://example.test/second'));
 assert.ok(!JSON.stringify(second).includes('https://example.test/first'));
 assert.equal(engine.stats().hits,1);
});

test('cached metadata does not invent employer skill mentions not present in the JD',()=>{
 const engine=createRetriever();
 const job={title:'Engineer',company:{name:'Employer'},description:'Maintain JavaScript services.',skills:['Kubernetes','Python']};
 const result=engine.retrieve(job,{roles:['Engineer'],skills:['Kubernetes']},{matched:[],missing:[],applicationUrl:'https://example.test/job'});
 assert.ok(!result.sources.filter(r=>r.source.startsWith('Job')).some(r=>/Kubernetes|Python/.test(r.text)));
});
