'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {validateVerifiedEligibility}=require('../../src/agent/verified-eligibility.js');
const {descriptionDigest}=require('../../src/agent/agent-core.js');
const job={description:'Fixture explicitly lists zero years of experience and monthly compensation.'};
const criteria={allEligibilityCriteriaStructured:true,minimumExperienceYears:0,allowedAccountTypes:['STUDENT'],visaSponsorshipAvailable:false,allowedWorkAuthorizations:['Fixture authorized'],educationRequired:false,salaryPeriod:'MONTHLY',salaryCurrency:'INR',salaryMax:1000};
test('verified structured eligibility requires exact evidence, explicit attestation and all mandatory criteria',()=>{
 const valid=validateVerifiedEligibility({confirmed:true,evidence:job.description,criteria},job,'fixture-admin');
 assert.equal(valid.eligibility.descriptionSha256,descriptionDigest(job.description));assert.equal(valid.salary.salaryMax,1000);
 assert.throws(()=>validateVerifiedEligibility({confirmed:false,evidence:job.description,criteria},job,'fixture-admin'),/Explicit/);
 assert.throws(()=>validateVerifiedEligibility({confirmed:true,evidence:'Fabricated employer qualifications',criteria},job,'fixture-admin'),/exact excerpt/);
 assert.throws(()=>validateVerifiedEligibility({confirmed:true,evidence:job.description,criteria:{...criteria,allowedWorkAuthorizations:undefined}},job,'fixture-admin'),/requires explicit/);
});
