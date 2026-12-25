'use strict';
const {plainDescription}=require('../job-import/plain-description.js');
const {descriptionDigest}=require('./agent-core.js');
const list=(input,max=20)=>Array.isArray(input)&&input.length<=max&&input.every(v=>typeof v==='string'&&v.trim()&&v.length<=200)?[...new Set(input.map(v=>v.trim()))]:null;
function validateVerifiedEligibility(input,job,actor){
 if(input?.confirmed!==true||typeof actor!=='string'||!actor||!job?.description)throw Error('Explicit administrator verification of a current employer posting is required.');
 const description=plainDescription(job.description),evidence=typeof input.evidence==='string'?input.evidence.trim():'';
 if(evidence.length<12||evidence.length>16000||!description.includes(evidence))throw Error('The evidence must be an exact excerpt from the current employer description.');
 const r=input.criteria;
 if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.allEligibilityCriteriaStructured!=='boolean')throw Error('Provide explicit structured criteria and indicate whether all prerequisites are covered.');
 const out={source:'EMPLOYER_VERIFIED',evidence,descriptionSha256:descriptionDigest(job.description),allEligibilityCriteriaStructured:r.allEligibilityCriteriaStructured,verifiedBy:actor,verifiedAt:new Date().toISOString()};
 const optionalBoolean=k=>{if(r[k]!==undefined){if(typeof r[k]!=='boolean')throw Error('Invalid '+k);out[k]=r[k];}};
 optionalBoolean('visaSponsorshipAvailable');optionalBoolean('educationRequired');
 if(r.minimumExperienceYears!==undefined){if(typeof r.minimumExperienceYears!=='number'||!Number.isFinite(r.minimumExperienceYears)||r.minimumExperienceYears<0||r.minimumExperienceYears>80)throw Error('Invalid minimum experience');out.minimumExperienceYears=r.minimumExperienceYears;}
 if(r.allowedAccountTypes!==undefined){const x=list(r.allowedAccountTypes,3);if(!x?.length||!x.every(v=>['STUDENT','FRESHER','PROFESSIONAL'].includes(v)))throw Error('Invalid career stage');out.allowedAccountTypes=x;}
 for(const k of ['acceptedEducation','allowedWorkAuthorizations'])if(r[k]!==undefined){const x=list(r[k]);if(!x?.length)throw Error('Invalid '+k);out[k]=x;}
 const salary={};
 if(r.salaryPeriod!==undefined){
  if(!['MONTHLY','ANNUAL','HOURLY','PROJECT'].includes(r.salaryPeriod))throw Error('Invalid salary period');
  if(typeof r.salaryCurrency!=='string'||!/^[A-Z]{3}$/.test(r.salaryCurrency)||typeof r.salaryMax!=='number'||!Number.isFinite(r.salaryMax)||r.salaryMax<0||r.salaryMax>9999999999)throw Error('Explicit employer salary maximum and currency required');
  if(r.salaryMin!==undefined&&(typeof r.salaryMin!=='number'||!Number.isFinite(r.salaryMin)||r.salaryMin<0||r.salaryMin>r.salaryMax))throw Error('Invalid salary minimum');
  out.salaryPeriod=r.salaryPeriod;salary.salaryMax=r.salaryMax;salary.salaryMin=r.salaryMin??null;salary.salaryCurrency=r.salaryCurrency;
 }
 if(out.allEligibilityCriteriaStructured&&(!(typeof out.minimumExperienceYears==='number')||!out.allowedAccountTypes?.length||typeof out.visaSponsorshipAvailable!=='boolean'||!out.allowedWorkAuthorizations?.length||!(out.educationRequired===false||out.acceptedEducation?.length)||out.salaryPeriod!=='MONTHLY'))throw Error('Background eligibility requires explicit experience, career stage, education, work authorization, sponsorship and monthly salary evidence; otherwise leave completeness false.');
 return {eligibility:out,salary};
}
module.exports={validateVerifiedEligibility};
