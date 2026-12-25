'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {evaluateJob,jobFingerprint,validateSettings,descriptionDigest}=require('../../src/agent/agent-core.js');
const settings=validateSettings({enabled:true,consent:true,roles:['Engineer'],skills:['React'],locations:['India'],employmentTypes:['INTERNSHIP'],remoteModes:['REMOTE']});
const job={id:'one',description:'Build with React.',title:'Engineer Intern',status:'ACTIVE',applyUrl:'https://job-boards.greenhouse.io/fixture/jobs/1',company:{name:'Fixture',industry:'Technology'},location:'India',employmentType:'INTERNSHIP',remoteMode:'REMOTE',sourceName:'GREENHOUSE',salaryMax:'10000',salaryCurrency:'INR'};
const verified={source:'EMPLOYER_VERIFIED',evidence:job.description,descriptionSha256:descriptionDigest(job.description),minimumExperienceYears:2,allowedAccountTypes:['STUDENT'],visaSponsorshipAvailable:false,salaryPeriod:'MONTHLY'};
const profile={experienceYears:2,accountType:'STUDENT',preferences:{visaSponsorshipNeeded:false,minimumSalary:9000,salaryCurrency:'INR',preferredIndustries:['Technology']}};
test('verified structured requirements reject actual eligibility conflicts, not unknown values',()=>{
 const j={...job,requirements:{verifiedEligibility:verified}};
 assert.equal(evaluateJob(j,settings,{...profile,experienceYears:1}).reason,'EXPERIENCE_REQUIREMENT');
 assert.equal(evaluateJob(j,settings,{...profile,accountType:'PROFESSIONAL'}).reason,'EDUCATION_OR_CAREER_STAGE');
 assert.equal(evaluateJob(j,settings,{...profile,preferences:{...profile.preferences,visaSponsorshipNeeded:true}}).reason,'VISA_SPONSORSHIP_UNAVAILABLE');
 assert.equal(evaluateJob(j,settings,{...profile,preferences:{...profile.preferences,minimumSalary:11000}}).reason,'SALARY_BELOW_MINIMUM');
 const good=evaluateJob(j,settings,profile);assert.equal(good.match.score,100);assert.equal(good.match.eligibilityDimensions.length,5);
 const unknown=evaluateJob(j,settings,{});assert.ok(unknown.match.eligibilityReview.length>=4);
});
test('unverified requirements and ambiguous pay units cannot be used as hard exclusions',()=>{
 const unverified={...job,requirements:{verifiedEligibility:{...verified,source:'UNVERIFIED'}}};
 assert.ok(evaluateJob(unverified,settings,{...profile,experienceYears:0}).match);
 const annual={...job,requirements:{verifiedEligibility:{...verified,salaryPeriod:'ANNUAL'}}};
 assert.ok(evaluateJob(annual,settings,{...profile,preferences:{...profile.preferences,minimumSalary:100000}}).match);
 const j={...job,requirements:{verifiedEligibility:verified}};
 assert.notEqual(jobFingerprint(j),jobFingerprint({...j,requirements:{verifiedEligibility:{...verified,minimumExperienceYears:4}}}));
 assert.equal(evaluateJob({...job,expiresAt:new Date(0)},settings,profile).reason,'EXPIRED_OR_INACTIVE');
});
