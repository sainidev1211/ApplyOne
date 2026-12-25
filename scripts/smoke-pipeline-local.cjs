'use strict';
// Runs only on the already configured local development platform, using private synthetic test accounts.
const fs=require('node:fs'),assert=require('node:assert/strict');
const base='http://localhost:3002/api/v1';const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function request(path,{token,method='GET',body}={}){
 const response=await fetch(base+path,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json();if(!response.ok)throw Error(path+' '+response.status+' '+data.message);return data.data;
}
(async()=>{
 const accounts=JSON.parse(fs.readFileSync('.local-dev/test-accounts.json','utf8'));
 const admin=await request('/auth/admin/login',{method:'POST',body:accounts.admin});
 const candidate=await request('/auth/login',{method:'POST',body:accounts.candidate});
 const at=admin.accessToken,token=candidate.accessToken;
 // Check actual scheduled refresh metadata. This test does not trigger an import.
 let sources;
 for(let attempt=0;attempt<30;attempt++){
  sources=await request('/job-imports',{token:at});
  if(sources.some(s=>s.lastStatus==='SUCCESS'&&s.lastSuccessAt&&s.nextRunAt))break;
  await sleep(5000);
 }
 assert.ok(sources.some(s=>s.lastStatus==='SUCCESS'&&s.lastSuccessAt&&s.nextRunAt),'Scheduled source refresh not observed');
 const before=await request('/agent',{token});
 const listed=await request('/jobs?role=Engineering&limit=100',{token});
 const skills=['React','JavaScript','Python','SQL','Git','TypeScript','Node.js','Machine Learning','Docker','REST'];
 const job=listed.items.find(j=>j.sourceName==='LEVER'&&j.importSourceId&&j.skills.some(skill=>skills.includes(skill))&&!before.tasks.some(t=>t.jobId===j.id));
 assert.ok(job,'Need a new actual fresh official Lever job with test skills');
 const settings={enabled:true,consent:true,roles:[job.title.slice(0,60)],skills,locations:job.location?[job.location.slice(0,70)]:[],employmentTypes:[job.employmentType],remoteModes:[job.remoteMode],dailyLimit:10};
 const started=Date.now();await request('/agent/settings',{token,method:'POST',body:settings});
 // Do not invoke /agent/run. Observe automatic minute tick and persistent stage audit.
 let state,task;
 for(let attempt=0;attempt<25;attempt++){
  state=await request('/agent',{token});
  task=state.tasks.find(t=>t.jobId===job.id);
  if(task&&state.pipeline?.status==='SUCCESS'&&new Date(state.pipeline.startedAt).getTime()>=started)break;
  await sleep(5000);
 }
 assert.ok(task,'Scheduler did not prepare the vetted job');assert.ok(task.grounding?.sources?.length,'Grounded evidence absent');
 assert.ok(task.draft?.summary&&task.draft?.validation,'Prepared review draft absent');
 assert.ok(state.pipeline?.stages?.some(s=>s.name==='QUEUE_PERSISTED'),'Queue persistence stage absent');
 assert.equal(state.tasks.filter(t=>t.jobId===job.id).length,1);
 assert.equal(task.state,'READY_FOR_REVIEW');
 console.log('PASS automatic agent tick: source refresh, fresh retrieval, ranking, draft validation and durable queue. Stages:',state.pipeline.stages.map(s=>s.name).join(' -> '));
 // Lever does not have a supported public application schema; handoff only. No external request.
 const fullName=candidate.user.fullName.trim().split(/\s+/),lastName=fullName.pop(),firstName=fullName.join(' ');
 const packet=await request('/agent/tasks/'+task.key+'/form-assist',{token,method:'POST',body:{consent:true,firstName,lastName}});
 assert.equal(packet.state,'HANDOFF_REQUIRED');assert.equal(packet.payload.provider,'LEVER');assert.equal(packet.schema.status,'PAGE_REVIEW_REQUIRED');
 assert.deepEqual(Object.keys(packet.payload.profile).sort(),['email','firstName','fullName','lastName','phone'].sort());
 assert.ok(packet.payload.resume.fileName);assert.ok(new Date(packet.payload.expiresAt)>new Date());
 const updated=await request('/agent',{token});
 assert.equal(updated.tasks.find(t=>t.key===task.key).state,'HANDOFF_REQUIRED');
 assert.equal(updated.tasks.filter(t=>t.state==='VERIFIED_SUBMITTED').length,before.tasks.filter(t=>t.state==='VERIFIED_SUBMITTED').length);
 await request('/agent/settings',{token,method:'POST',body:{...settings,enabled:false}});
 console.log('PASS explicit form-assist packet, no employer submission or fake receipt; candidate remains in manual handoff.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
