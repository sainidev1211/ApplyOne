'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const m=require('../../src/agent/manual-core.js');
const {summarizeAgentTasks}=require('../../src/agent/dashboard-activity.js');
const now=new Date('2026-12-24T12:00:00Z');
const job={id:'3cd5b53a-bc6d-453f-8cd3-2b1bd9ffc001',title:'Engineer Intern',company:{name:'Example'},sourceName:'LEVER',applyUrl:'https://jobs.lever.co/example/3cd5b53a-bc6d-453f-8cd3-2b1bd9ffc001/apply?source=tracking',location:'India'};
test('manual record validates explicit confirmation and input bounds',()=>{
  assert.throws(()=>m.validateManual({company:'Example',title:'Intern'},null,now),/Confirm/);
  assert.throws(()=>m.validateManual({confirmed:true,company:'X',title:'Intern',notes:'a'.repeat(501)},null,now),/Notes/);
  assert.throws(()=>m.validateManual({confirmed:true,company:'X',title:'Intern',appliedAt:'2027-01-01'},null,now),/date/);
  assert.throws(()=>m.validateManual({confirmed:true,company:'X',title:'Intern',applicationUrl:'https://evil.example.com/secret'},null,now),/official/);
  assert.throws(()=>m.validateManual({confirmed:true},{...job,sourceName:'MANUAL'},now),/eligible/);
});
test('trusted job fields supersede caller company title and URL',()=>{
  const a=m.validateManual({confirmed:true,company:'Attacker',title:'Bad',applicationUrl:'https://evil.example.com',receipt:'test reference'},job,now);
  assert.equal(a.company,'Example');assert.equal(a.title,'Engineer Intern');assert.equal(a.jobId,job.id);
  assert.equal(a.applicationUrl,'https://jobs.lever.co/example/3cd5b53a-bc6d-453f-8cd3-2b1bd9ffc001');
  assert.equal(a.reportedReceipt,'test reference');
});
test('canonicalization deduplicates query/apply variants and job ID',()=>{
  const a=m.validateManual({confirmed:true},job,now);
  assert.ok(m.sameApplication(a,{applicationUrl:job.applyUrl}));
  assert.ok(m.sameApplication(a,{jobId:job.id,applicationUrl:'https://example.com'}));
  assert.equal(m.officialUrl('https://boards.greenhouse.io/company/jobs/12?utm_source=secret'),'https://job-boards.greenhouse.io/company/jobs/12');
  assert.ok(!m.officialUrl('https://jobs.lever.co/company'));
});
test('convert queued agent task without duplicate and refuse protected states',()=>{
  const a=m.validateManual({confirmed:true},job,now);
  for(const state of ['VERIFIED_SUBMITTED','UNCERTAIN','SUBMITTING'])assert.throws(()=>m.makeManual(a,{state},now),/cannot be overwritten/);
  const task=m.makeManual(a,{key:'existing',state:'QUEUED',createdAt:new Date('2026-12-01')},now);
  assert.equal(task.key,'existing');assert.equal(task.state,'USER_REPORTED');assert.equal(task.method,'MANUAL');assert.equal(task.manualStatus,'SUBMITTED');
  assert.equal(m.makeManual(a,task,now),task);
});
test('manual follow-up preserves self-report history and distinct verified count',()=>{
  const a=m.validateManual({confirmed:true,notes:'Sent on official portal',receipt:'user-evidence'},job,now),task=m.makeManual(a,null,now);
  assert.throws(()=>m.updateManual(task,{status:'VERIFIED_SUBMITTED',confirmed:true},now),/valid status/);
  assert.throws(()=>m.updateManual(task,{status:'INTERVIEW'},now),/Confirm/);
  const interview=m.updateManual(task,{confirmed:true,status:'INTERVIEW'},new Date('2026-12-24T12:10:00Z'));
  assert.equal(interview.state,'USER_REPORTED');assert.equal(interview.manualStatus,'INTERVIEW');assert.equal(interview.history.length,2);
  const summary=summarizeAgentTasks([interview,{...interview,key:'other',state:'VERIFIED_SUBMITTED',receipt:'verified'}]);
  assert.equal(summary.manual,1);assert.equal(summary.agent,1);assert.equal(summary.verified,1);assert.equal(summary.reported,1);
  const row=summary.rows.find(r=>r.key===task.key);
  assert.equal(row.receipt,null);assert.equal(row.reportedReceipt,'user-evidence');assert.equal(row.notes,'Sent on official portal');assert.equal(row.manualStatus,'INTERVIEW');
});
