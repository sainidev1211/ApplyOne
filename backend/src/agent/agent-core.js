'use strict';
const { createHash } = require('node:crypto');
const {plainDescription}=require('../job-import/plain-description.js');
const {listSkills}=require('../job-import/provider-core.js');
const {bufferOf}=require('../drive-archive/archive-core.js');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const stable=value=>Array.isArray(value)?value.map(stable):value instanceof Date?value.toISOString():value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value??null;
const PROFILE_FIELDS=['fullName','email','phone','accountType','hasExperience','companyName','roleDetails','employmentTypes','lastMonthlyPackage','expectedPackageFullTime','expectedPackagePartTime','expectedPackageInternship','expectedPackages','education','qualifications','skills','currentCompany','currentPosition','experienceYears','country','city','timezone','noticePeriodDays','workAuthorization','bio','linkedinUrl','githubUrl','portfolioUrl','preferences'];
function jobFingerprint(job){
  const description=plainDescription(typeof job?.description==='string'?job.description:'');
  if(!description||!job?.id||!safeUrl(job.applyUrl))return null;
  return digest(stable({id:String(job.id),title:job.title,description,location:job.location,employmentType:job.employmentType,remoteMode:job.remoteMode,sourceName:job.sourceName,companyId:job.company?.id||job.companyId,company:job.company?.name,industry:job.company?.industry,requirements:job.requirements,experienceRequired:job.experienceRequired,salaryMin:job.salaryMin==null?null:String(job.salaryMin),salaryMax:job.salaryMax==null?null:String(job.salaryMax),salaryCurrency:job.salaryCurrency,importSourceId:job.importSourceId,applicationUrl:safeUrl(job.applyUrl)}));
}
function profileFingerprint(profile,settings){
  const resume=(profile?.resumes||[]).find(r=>r.isDefault===true&&r.status==='ACTIVE');
  const bytes=bufferOf(resume?.fileData);
  if(!profile||!resume?.id||!bytes?.length||bytes.length>10*1024*1024||!resume.fileName||!resume.mimeType)return null;
  const matching=Object.fromEntries(['roles','skills','locations','employmentTypes','remoteModes'].map(k=>[k,settings?.[k]||[]]));
  return digest(stable({profile:Object.fromEntries(PROFILE_FIELDS.map(k=>[k,profile[k]??null])),matching,resume:{id:String(resume.id),version:resume.version??null,fileName:resume.fileName,mimeType:resume.mimeType,sha256:createHash('sha256').update(bytes).digest('hex')}}));
}
function freshEvidence(task,job,profile,settings,minimumMatchScore=0){
  const j=jobFingerprint(job),p=profileFingerprint(profile,settings);
  let match=null;try{match=job&&settings?evaluateJob(job,settings,profile).match:null;}catch{return false;}
  return !!(task?.jobFingerprint&&task.profileFingerprint&&j&&p&&j===task.jobFingerprint&&p===task.profileFingerprint&&match&&Number.isFinite(match.score)&&match.score>=minimumMatchScore);
}

const clean = (value) => String(value ?? '').trim();
const normalize = (value) => clean(value).toLowerCase();
const uniqueList = (values, limit = 20) =>
  [
    ...new Set(
      (Array.isArray(values) ? values : [])
        .map(clean)
        .filter(Boolean)
        .map((v) => v.slice(0, 80)),
    ),
  ].slice(0, limit);
const safeUrl = (value) => {
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      !url.hostname.includes('.') ||
      /^(localhost|\d+(\.\d+){3})$/i.test(url.hostname)
    )
      return null;
    url.hash = '';
    for (const key of [...url.searchParams.keys()])
      if (/^(utm_|ref$|source$|tracking)/i.test(key))
        url.searchParams.delete(key);
    url.searchParams.sort();
    return url.toString();
  } catch {
    return null;
  }
};
const allowedTypes = [
  'FULL_TIME',
  'PART_TIME',
  'INTERNSHIP',
  'CONTRACT',
  'FREELANCE',
];
const allowedModes = ['REMOTE', 'HYBRID', 'ONSITE'];
function validateSettings(input = {}) {
  const roles = uniqueList(input.roles);
  const skills = uniqueList(input.skills, 40);
  const locations = uniqueList(input.locations);
  const types = uniqueList(input.employmentTypes).filter((s) =>
    allowedTypes.includes(s),
  );
  const modes = uniqueList(input.remoteModes).filter((s) =>
    allowedModes.includes(s),
  );
  const dailyLimit = Number(input.dailyLimit ?? 5);
  if (!Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 25)
    throw Error('Daily preparation limit must be 1–25.');
  if (
    input.enabled === true &&
    (!roles.length ||
      !skills.length ||
      !types.length ||
      !modes.length ||
      input.consent !== true)
  )
    throw Error(
      'Confirm roles, skills, employment types, work modes and consent before enabling the agent.',
    );
  return {
    enabled: input.enabled === true,
    consent: input.consent === true,
    roles,
    skills,
    locations,
    employmentTypes: types,
    remoteModes: modes,
    dailyLimit,
  };
}
function matchJob(job, settings, now = new Date()) {
  if (
    job.status !== 'ACTIVE' ||
    job.deletedAt ||
    (job.expiresAt && new Date(job.expiresAt) <= now)
  )
    return null;
  const description=plainDescription(typeof job.description==='string'?job.description:'');
  // Never prepare a score, inferred requirements or draft when the employer provided no JD.
  if(!description)return null;
  const url = safeUrl(job.applyUrl);
  if (
    !url ||
    !settings.employmentTypes.includes(job.employmentType) ||
    !settings.remoteModes.includes(job.remoteMode)
  )
    return null;
  const title = normalize(job.title),
    location = normalize(job.location);
  const roleMatches = settings.roles.filter((role) =>
    title.includes(normalize(role)),
  );
  if (
    !roleMatches.length ||
    (settings.locations.length &&
      !settings.locations.some((place) => location.includes(normalize(place))))
  )
    return null;
  const required = uniqueList(listSkills(description), 40);
  const confirmed = new Set(settings.skills.map(normalize));
  const matched = required.filter((skill) => confirmed.has(normalize(skill)));
  const missing = required.filter((skill) => !confirmed.has(normalize(skill)));
  if (required.length && !matched.length) return null;
  const score = required.length
    ? Math.round((matched.length / required.length) * 100)
    : null;
  const company = job.company?.name || '';
  if (!company) return null;
  const key = createHash('sha256').update(url).digest('hex');
  return {
    key,
    jobId: String(job.id),
    title: clean(job.title),
    company: clean(company),
    ...(job.company?.id?{companyId:String(job.company.id)}:{}),
    location: clean(job.location),
    employmentType:clean(job.employmentType),
    remoteMode:clean(job.remoteMode),
    applicationUrl: url,
    roleMatches,
    matched,
    missing,
    score,
    descriptionAvailable:true,
    jobFingerprint:jobFingerprint(job),
    eligibilityReview:['Compensation, visa sponsorship, education and experience requirements must be confirmed from the employer posting by the candidate. Skill alignment is not an eligibility decision.'],
    sourceName: clean(job.sourceName) || 'Job directory',
  };
}
// Employer structured evidence must be explicitly verified; never infer hard
// eligibility or salary units from vague description text or candidate geography.
function evaluateJob(job,settings,profile={},now=new Date()){
  const reject=reason=>({match:null,reason});
  if(job.status!=='ACTIVE'||job.deletedAt||(job.expiresAt&&new Date(job.expiresAt)<=now))return reject('EXPIRED_OR_INACTIVE');
  if(!plainDescription(typeof job.description==='string'?job.description:''))return reject('MISSING_EMPLOYER_DESCRIPTION');
  if(!safeUrl(job.applyUrl))return reject('UNVERIFIED_APPLICATION_URL');
  if(!settings.employmentTypes.includes(job.employmentType)||!settings.remoteModes.includes(job.remoteMode))return reject('EMPLOYMENT_TYPE_OR_MODE');
  if(!settings.roles.some(r=>normalize(job.title).includes(normalize(r))))return reject('ROLE_MISMATCH');
  if(settings.locations.length&&!settings.locations.some(l=>normalize(job.location).includes(normalize(l))))return reject('LOCATION_MISMATCH');
  const m=matchJob(job,settings,now);
  if(!m)return reject('NO_CONFIRMED_SKILL_MATCH_OR_EMPLOYER');
  const req=job.requirements?.verifiedEligibility;
  const description=plainDescription(job.description);
  const evidence=req?.source==='EMPLOYER_VERIFIED'&&typeof req.evidence==='string'&&req.evidence.trim()&&description.includes(req.evidence)&&req.descriptionSha256===digest(description)?req:null;
  const pref=profile.preferences||{},unknown=[],dimensions=[];
  const known=(name,pass,weight,hard=true)=>{
    dimensions.push({name,passed:pass,weight});return !hard||pass;
  };
  if(evidence&&typeof evidence.minimumExperienceYears==='number'&&Number.isFinite(evidence.minimumExperienceYears)&&evidence.minimumExperienceYears>=0){
    if(typeof profile.experienceYears==='number'&&Number.isFinite(profile.experienceYears)){if(!known('EXPERIENCE',profile.experienceYears>=evidence.minimumExperienceYears,15))return reject('EXPERIENCE_REQUIREMENT');}
    else unknown.push('Experience requirement: confirm verified years.');
  }else unknown.push('Experience requirement not structured: review employer posting.');
  const allowed=evidence?.allowedAccountTypes;
  if(Array.isArray(allowed)&&allowed.length&&allowed.every(x=>['STUDENT','FRESHER','PROFESSIONAL'].includes(x))){
    if(['STUDENT','FRESHER','PROFESSIONAL'].includes(profile.accountType)){if(!known('EDUCATION_OR_CAREER_STAGE',allowed.includes(profile.accountType),10))return reject('EDUCATION_OR_CAREER_STAGE');}
    else unknown.push('Education/career stage: confirm candidate information.');
  }else unknown.push('Education and qualifications: review actual employer requirements.');
  if(evidence?.visaSponsorshipAvailable===false&&pref.visaSponsorshipNeeded===true)return reject('VISA_SPONSORSHIP_UNAVAILABLE');
  if(typeof evidence?.visaSponsorshipAvailable==='boolean'&&typeof pref.visaSponsorshipNeeded==='boolean')known('SPONSORSHIP',!pref.visaSponsorshipNeeded||evidence.visaSponsorshipAvailable,10);
  else unknown.push('Work authorization and sponsorship: review explicit local eligibility.');
  // Existing settings label is a monthly INR expectation. Compare only an
  // explicitly monthly employer maximum in the same currency, never guess units.
  if(evidence?.salaryPeriod==='MONTHLY'&&Number.isFinite(pref.minimumSalary)&&pref.minimumSalary>=0&&job.salaryMax!=null&&normalize(job.salaryCurrency)===normalize(pref.salaryCurrency||'INR')&&Number.isFinite(Number(job.salaryMax))){
    if(!known('MONTHLY_SALARY',Number(job.salaryMax)>=pref.minimumSalary,10))return reject('SALARY_BELOW_MINIMUM');
  }else unknown.push('Salary range, currency or pay period not confirmed for automatic comparison.');
  if(Array.isArray(pref.preferredIndustries)&&pref.preferredIndustries.length&&typeof job.company?.industry==='string'&&job.company.industry.trim())known('INDUSTRY_PREFERENCE',pref.preferredIndustries.some(x=>normalize(x)===normalize(job.company.industry)),5,false);
  // Do not turn unknown skills into a high confidence score.
  const weighted=Number.isFinite(m.score)?Math.round((m.score*60+dimensions.reduce((n,d)=>n+(d.passed?100*d.weight:0),0))/(60+dimensions.reduce((n,d)=>n+d.weight,0))):null;
  const authorized=Array.isArray(evidence?.allowedWorkAuthorizations)&&evidence.allowedWorkAuthorizations.length&&typeof profile.workAuthorization==='string'&&evidence.allowedWorkAuthorizations.some(v=>normalize(v)===normalize(profile.workAuthorization));
  const education=evidence?.educationRequired===false||Array.isArray(evidence?.acceptedEducation)&&typeof profile.education==='string'&&evidence.acceptedEducation.some(v=>normalize(v)===normalize(profile.education));
  // Additional requirements cannot be inferred. Even with score 100, background
  // submissions require a current explicit employer eligibility review and all
  // required matching dimensions proved, plus work authorization and education.
  const backgroundEligible=!!(evidence?.allEligibilityCriteriaStructured===true&&authorized&&education&&unknown.length===0&&Number.isFinite(weighted)&&dimensions.filter(d=>d.name!=='INDUSTRY_PREFERENCE').every(d=>d.passed));
  return {reason:Number.isFinite(weighted)?'MATCH_EVIDENCE':'UNSCORED_SKILLS',match:{...m,score:weighted,skillScore:m.score,eligibilityDimensions:dimensions,eligibilityReview:unknown,backgroundEligible}};
}
function makeTask(match, now = new Date()) {
  return {
    ...match,
    state: 'QUEUED',
    lifecycleHistory:[{status:'DISCOVERED',at:now},{status:'MATCHED',at:now}],
    method: 'AGENT',
    createdAt: now,
    updatedAt: now,
    attempts: 0,
    retryAt: now,
    reason: 'Awaiting preparation',
  };
}
function prepareTask(task, profile, now = new Date()) {
  const resume = (profile.resumes || []).find(
    (r) => r.isDefault && r.status !== 'ARCHIVED',
  );
  const missing = ['fullName', 'email', 'phone'].filter(
    (key) => !clean(profile[key]),
  );
  if (!resume) missing.push('active resume');
  return {
    ...task,
    updatedAt: now,
    state: missing.length ? 'NEEDS_ATTENTION' : 'READY_FOR_REVIEW',
    lifecycleHistory:[...(task.lifecycleHistory||[]),{status:'PREPARING',at:now},{status:'REVIEW_REQUIRED',at:now}].slice(-50),
    resumeId: resume?.id || null,
    resumeVersion: resume?.version ?? null,
    profileSource: profile.profileSource || 'CANONICAL_MONGO',
    reason: missing.length
      ? `Missing confirmed details: ${missing.join(', ')}`
      : 'Review the matched role and your resume. Employer-specific questions, consent, sign-in and assessments require you.',
    missingProfile: missing,
    preparedAt: now,
    draft: {
      // Only user-confirmed facts are written as claims. Extracted resume
      // snippets stay explicitly unconfirmed and are never sent automatically.
      coverLetter: missing.length?null:[`Dear ${task.company} hiring team,`,`I am interested in the ${task.title} position. ${task.matched?.length?'My confirmed skills relevant to the advertised role include '+task.matched.join(', ')+'.':'I would welcome the opportunity to discuss my qualifications.'}`,profile.education?'My confirmed education: '+clean(profile.education).slice(0,400)+'.':'',typeof profile.experienceYears==='number'?'My confirmed work experience is '+profile.experienceYears+' years.':'','I would appreciate the opportunity to discuss how my background aligns with this role.',`Regards,
${clean(profile.fullName)}`].filter(Boolean).join('\n\n'),
      resumeEvidence:profile.resumeEvidence||null,
      summary: task.matched?.length
        ? `Interested in ${task.title} at ${task.company}. Confirmed skills mentioned in the employer description: ${task.matched.join(', ')}. Review the original resume and job requirements before using this draft.`
        : `Interested in ${task.title} at ${task.company}. Review the original listing and your confirmed qualifications before applying.`,
      validation: missing.length ? `Missing confirmed facts: ${missing.join(', ')}. No employer action authorized.` : 'Profile fields and active resume found. Eligibility, compensation, legal consent, custom questions and all submission details still require candidate review.',
      preparedAt: now,
    },
  };
}
function retryTask(task, now = new Date()) {
  const attempts = task.attempts + 1;
  return {
    ...task,
    attempts,
    updatedAt: now,
    retryAt: new Date(now.getTime() + Math.min(60, 2 ** attempts) * 60000),
    state: attempts >= 3 ? 'NEEDS_ATTENTION' : 'QUEUED',
    reason:
      attempts >= 3
        ? 'Preparation failed repeatedly; retry after checking your profile.'
        : 'Temporary preparation error. Retry scheduled.',
  };
}
function transition(task, action, input = {}, now = new Date()) {
  const next = { ...task, updatedAt: now };
  if (action === 'approve' && task.state === 'READY_FOR_REVIEW')
    return {
      ...next,
      state: 'HANDOFF_REQUIRED',
      reason:
        'Open the official employer application form and submit yourself.',
    };
  if (action === 'report' && task.state === 'HANDOFF_REQUIRED') {
    const receipt = clean(input.receipt);
    if (!receipt || receipt.length > 300)
      throw Error(
        'Provide a brief confirmation reference (1–300 characters; no passwords or sensitive data).',
      );
    return {
      ...next,
      state: 'USER_REPORTED',
      method:'MANUAL', manualStatus:'SUBMITTED', reportedReceipt:receipt,
      receipt, appliedAt:now, reportedAt: now, history:[{status:'SUBMITTED',at:now}],
      reason:
        'You reported submission; employer receipt not independently verified.',
    };
  }
  if (
    action === 'cancel' &&
    [
      'QUEUED',
      'READY_FOR_REVIEW',
      'NEEDS_ATTENTION',
      'HANDOFF_REQUIRED',
    ].includes(task.state)
  )
    return {
      ...next,
      state: 'CANCELLED',
      reason: 'Cancelled by candidate; no submission performed by ApplyOne.',
    };
  if ((action === 'retry' && task.state === 'NEEDS_ATTENTION') || (action==='refresh' && ['READY_FOR_REVIEW','NEEDS_ATTENTION','HANDOFF_REQUIRED'].includes(task.state)))
    return {
      ...next,
      state: 'QUEUED',
      retryAt: now,
      attempts: 0,
      reason: 'Preparation retry requested',
    };
  throw Error(
    'This action is not permitted for the current application state.',
  );
}
// Bounded dispatcher: failures are isolated and every input is visited at most once.
async function runBounded(items, limit, handler) {
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const item = items[index++];
      try { await handler(item); } catch { /* one user's error cannot starve the others */ }
    }
  }
  await Promise.all(Array.from({length:Math.min(items.length,limit)},worker));
}
const AGENT_CONCURRENCY = 1;
const MANUAL_COOLDOWN_MS = 60_000;
const LEASE_MS = 600_000;
const failureBackoffMs = failures => Math.min(60,2 ** Math.min(6,Math.max(1,failures))) * 60_000;
module.exports = {
  jobFingerprint, profileFingerprint, freshEvidence, PROFILE_FIELDS, descriptionDigest:description=>digest(plainDescription(description)),
  runBounded, AGENT_CONCURRENCY, MANUAL_COOLDOWN_MS, LEASE_MS, failureBackoffMs,
  validateSettings,
  matchJob, evaluateJob,
  makeTask,
  prepareTask,
  retryTask,
  transition,
  safeUrl,
};
