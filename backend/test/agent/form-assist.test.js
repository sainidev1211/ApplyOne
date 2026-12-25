'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {candidatePayload,discover,officialJobUrl}=require('../../src/agent/form-assist-core.js');
const task={sourceName:'GREENHOUSE',applicationUrl:'https://job-boards.greenhouse.io/fixture/jobs/123',title:'Controlled role'};
const profile={fullName:'Controlled Candidate',email:'test@example.test',phone:'0000000',passwordHash:'DO_NOT_EXPORT',otp:'DO_NOT_EXPORT'};
test('form-assist exports only explicit consented candidate profile fields, exact reviewed name and 10 minute expiry',()=>{
 const now=new Date(); const payload=candidatePayload(task,profile,{fileName:'Synthetic.pdf',fileData:Buffer.from('no export')},{firstName:'Controlled',lastName:'Candidate',consent:true},now);
 assert.deepEqual(Object.keys(payload.profile),['firstName','lastName','fullName','email','phone']);
 assert.equal(new Date(payload.expiresAt)-now,600000);assert.equal(payload.resume.fileName,'Synthetic.pdf');assert.ok(!JSON.stringify(payload).includes('DO_NOT_EXPORT'));
 assert.throws(()=>candidatePayload(task,profile,{fileName:'Synthetic.pdf'},{firstName:'Wrong',lastName:'Candidate',consent:true}));
 assert.throws(()=>candidatePayload(task,profile,{fileName:'Synthetic.pdf'},{firstName:'Controlled',lastName:'Candidate',consent:false}));
 assert.equal(officialJobUrl('https://job-boards.greenhouse.io.evil.invalid/fixture/jobs/123'),null);
});
test('Greenhouse schema fetch uses only vetted read endpoint, no candidate details, unknown fields handoff',async()=>{
 const result=await discover(task,async(url,options)=>{assert.equal(url,'https://boards-api.greenhouse.io/v1/boards/fixture/jobs/123?questions=true');assert.equal(options.method,undefined);assert.ok(!options.headers.Authorization);return {ok:true,text:async()=>JSON.stringify({id:123,title:'Controlled role',questions:[{required:true,fields:[{name:'email'}]},{required:true,fields:[{name:'custom_assessment'}]}]})}});
 assert.deepEqual(result.knownFields,['email']);assert.match(result.requiresReview.join(' '),/Required employer-specific/);
 const lever=await discover({...task,sourceName:'LEVER',applicationUrl:'https://jobs.lever.co/fixture/11111111-1111-1111-1111-111111111111'},()=>{throw Error('must not scrape');});
 assert.equal(lever.status,'PAGE_REVIEW_REQUIRED');
});
