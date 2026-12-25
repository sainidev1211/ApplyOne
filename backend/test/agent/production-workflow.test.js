'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {entitlement,PLAN_LIMITS}=require('../../src/agent/entitlement.js');
const {AGENT_CONCURRENCY}=require('../../src/agent/agent-core.js');
const greenhouse=require('../../src/agent/greenhouse-submit.js');
test('verified plans expose exact tier quota and sequential default',async()=>{
 const row=(slug,amount)=>({plans:[{slug,monthlyPrice:amount,status:'ACTIVE',currency:'INR'}],captures:[{amount}]});
 const make=rows=>({collection:()=>({aggregate:function(q){assert.equal(q[0].$match.status,'ACTIVE');assert.equal(q[2].$lookup.pipeline[0].$match.testMode,false);assert.equal(q[2].$lookup.pipeline[0].$match.status,'SUCCESS');return{toArray:async()=>rows};}})});
 for(const [slug,amount] of [['professional',299],['premium',399],['elite',499]]){
  const result=await entitlement(make([row(slug,amount)]),'fixture');
  assert.equal(result.planSlug,slug);assert.deepEqual(result.limits,PLAN_LIMITS[slug]);
 }
 assert.equal((await entitlement(make([row('professional',299),row('elite',499)]),'fixture')).planSlug,'elite');
 assert.equal((await entitlement(make([{...row('professional',299),captures:[{amount:1}]}]),'fixture')).allowed,false);
 assert.equal(AGENT_CONCURRENCY,1);
});
test('pre-dispatch guard refusal never issues POST or fabricates receipt',async()=>{
 const task={title:'Fixture',sourceName:'GREENHOUSE',applicationUrl:'https://job-boards.greenhouse.io/fixture/jobs/123'};
 const candidate={firstName:'Test',lastName:'Candidate',email:'fixture@example.test',phone:'000',mimeType:'application/pdf',fileName:'fixture.pdf',resumeBytes:Buffer.from('fixture')};
 const calls=[];
 const result=await greenhouse.submit(task,candidate,{config:JSON.stringify({fixture:'not-real'}),beforeDispatch:async()=>false,fetcher:async(url,opts)=>{calls.push(opts.method||'GET');return new Response(JSON.stringify({id:123,title:'Fixture',questions:[]}));}});
 assert.deepEqual(calls,['GET']);assert.equal(result.state,'HANDOFF_REQUIRED');assert.equal(result.receipt,undefined);
});
test('prepared evidence rejects stale role description, resume bytes/version, confirmed preferences and missing legacy fingerprints',()=>{
 const core=require('../../src/agent/agent-core.js');
 const job={id:'12345678-1234-4321-8321-123456789abc',title:'Engineer Intern',company:{id:'fixture-company',name:'Fixture'},importSourceId:'fixture-source',sourceName:'GREENHOUSE',description:'Build React components.',location:'India',status:'ACTIVE',employmentType:'INTERNSHIP',remoteMode:'REMOTE',expiresAt:new Date(Date.now()+3600000),applyUrl:'https://job-boards.greenhouse.io/fixture/jobs/123'};
 const profile={fullName:'Fixture',email:'fixture@example.test',phone:'000',preferences:{minimumSalary:25000,visaSponsorshipNeeded:false},workAuthorization:'India',resumes:[{id:'resume',version:1,fileName:'fixture.pdf',mimeType:'application/pdf',fileData:Buffer.from('fixture'),isDefault:true,status:'ACTIVE'}]};
 const settings={roles:['Engineer'],skills:['React'],locations:['India'],employmentTypes:['INTERNSHIP'],remoteModes:['REMOTE']};
 const task={...core.matchJob(job,settings),profileFingerprint:core.profileFingerprint(profile,settings)};
 assert.ok(core.freshEvidence(task,job,profile,settings,70));
 for(const edited of [{...job,description:'Build React components. New visa requirement.'},{...job,title:'Senior Engineer Intern'},{...job,location:'USA'},{...job,importSourceId:'another-source'}])assert.equal(core.freshEvidence(task,edited,profile,settings,70),false);
 for(const edited of [{...profile,preferences:{...profile.preferences,minimumSalary:50000}},{...profile,workAuthorization:'Other'},{...profile,resumes:[{...profile.resumes[0],version:2}]},{...profile,resumes:[{...profile.resumes[0],fileData:Buffer.from('updated')}]},{...profile,resumes:[]}])assert.equal(core.freshEvidence(task,job,edited,settings,70),false);
 assert.equal(core.freshEvidence(task,job,profile,{...settings,roles:['Engineer Intern']},70),false);
 assert.equal(core.freshEvidence({id:task.id},job,profile,settings,70),false);
 assert.equal(core.freshEvidence(task,null,profile,settings,70),false);
 assert.equal(core.freshEvidence(task,job,profile,settings,101),false);
 assert.equal(core.transition({...task,state:'READY_FOR_REVIEW'},'refresh').state,'QUEUED');
 for(const state of ['VERIFIED_SUBMITTED','UNCERTAIN','SUBMITTING','USER_REPORTED'])assert.throws(()=>core.transition({...task,state},'refresh'),/not permitted/);
});
