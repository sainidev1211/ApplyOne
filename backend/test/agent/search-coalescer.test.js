'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {PublicQueryCoalescer}=require('../../src/search/public-query-coalescer.js');
test('simultaneous identical public queries share in-flight SQL work, never completed data',async()=>{
 const c=new PublicQueryCoalescer();let reads=0,done;
 const task=()=>{reads++;return new Promise(r=>{done=r;});};
 const requests=Array.from({length:40},()=>c.get({query:'engineering',sourceRevision:'A'},task));
 await Promise.resolve();assert.equal(reads,1);assert.equal(c.pending.size,1);done({total:1});const data=await Promise.all(requests);assert.ok(data.every(r=>r.total===1));assert.equal(c.pending.size,0);
 const second=c.get({query:'engineering',sourceRevision:'A'},async()=>{reads++;return {total:0};});assert.equal((await second).total,0);assert.equal(reads,2);
});
test('distinct filters/watermarks, errors and capacity never serve wrong/stale public data',async()=>{
 const c=new PublicQueryCoalescer(2);let pendingA;const a=c.get({query:'x',source:'A'},()=>new Promise(r=>{pendingA=r;}));
 let pendingB;const b=c.get({query:'x',source:'B'},()=>new Promise(r=>{pendingB=r;}));
 const distinct=await c.get({query:'y',source:'A'},async()=>3);assert.equal(distinct,3);assert.ok(c.pending.size<=2);
 pendingA(1);pendingB(2);assert.deepEqual(await Promise.all([a,b]),[1,2]);
 await assert.rejects(c.get({query:'fail'},()=>Promise.reject(Error('test error'))));assert.equal(c.pending.size,0);
 assert.equal(await c.get({query:'fail'},()=>4),4);
});
