'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {lifecycle,reportApplications}=require('../../src/agent/application-report.js');
const t={key:'fixture-job',company:'Fixture',state:'VERIFIED_SUBMITTED',reservationId:'r1',draft:{secret:'SECRET'},notes:'PRIVATE',resumeVersion:2,updatedAt:new Date()};
test('a verified receipt is required even if the task claims success; uncertain and failures distinct',()=>{
 assert.equal(lifecycle(t),'VERIFICATION_REQUIRED');
 assert.equal(lifecycle(t,{state:'VERIFIED_SUBMITTED'}),'VERIFICATION_REQUIRED');
 assert.equal(lifecycle(t,{state:'VERIFIED_SUBMITTED',receipt:'receipt_1'}),'SUBMITTED');
 assert.equal(lifecycle(t,{state:'UNCERTAIN'}),'VERIFICATION_REQUIRED');
 assert.equal(lifecycle(t,{state:'FAILED_CONCLUSIVE'}),'FAILED');
 assert.equal(lifecycle({...t,state:'HANDOFF_REQUIRED'},{state:'CANCELLED'}),'REVIEW_REQUIRED');
});
test('report retains orphan claims without leaking applicant drafts, notes or private documents',()=>{
 const rows=reportApplications('user1',[t],[{reservationId:'r1',state:'VERIFIED_SUBMITTED',receipt:'receipt_1',dispatchedAt:new Date()},{reservationId:'orphan',state:'UNCERTAIN'}]);
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.userId==='user1'));
 assert.equal(rows.find(x=>x.applicationId===t.key).verificationReference,'receipt_1');
 assert.equal(rows.find(x=>x.applicationId==='orphan').status,'VERIFICATION_REQUIRED');
 assert.equal(rows.find(x=>x.applicationId===t.key).resumeVersion,2);
 assert.ok(!JSON.stringify(rows).includes('SECRET'));assert.ok(!JSON.stringify(rows).includes('PRIVATE'));
});
