'use strict';
const {createHash}=require('node:crypto');
const {period,snapshot}=require('../agent/automation-ledger.js');
const {lifecycle}=require('../agent/application-report.js');
const HEADERS=Object.freeze({
 USERS:'user_id,full_name,email,target_roles,skills,experience,preferred_locations,employment_type,expected_salary,subscription_plan,subscription_status,daily_limit,monthly_limit,automation_enabled,last_processed_at,next_run_at,processing_status',
 JOB_APPLICATIONS:'application_id,user_id,company_name,company_id,position,job_id,job_url,location,employment_type,match_score,application_method,application_status,applied_at,verification_reference,resume_version,failure_reason,last_updated_at',
 JOB_DISCOVERY:'job_id,company_name,company_id,position,job_description,job_url,source,required_skills,experience_required,location,salary,discovered_at,verification_status,expiration_status',
 AUTOMATION_QUEUE:'task_id,user_id,scheduled_at,priority,task_status,attempts,started_at,completed_at,error_message',
 AUTOMATION_LOGS:'log_id,run_id,user_id,agent_name,action,status,message,timestamp',
 DAILY_REPORTS:'date,user_id,jobs_discovered,jobs_matched,applications_attempted,applications_successful,applications_failed,duplicates_skipped,pending_reviews,remaining_quota',
});
const TABLES=Object.keys(HEADERS);
const header=name=>HEADERS[name].split(',');
const text=(v,max=500)=>typeof v==='string'?v.trim().slice(0,max):typeof v==='number'&&Number.isFinite(v)?String(v):v===true?'true':v===false?'false':'';
const list=v=>Array.isArray(v)?v.map(x=>text(x,100)).filter(Boolean).join(', ').slice(0,2000):text(v);
const date=v=>{if(!v)return '';const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString():''};
const day=(v,z)=>date(v)?period(new Date(v),z).day:'';
const integer=v=>Number.isSafeInteger(v)&&v>=0?v:0;
const safeReference=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v)?v:'';
const sourceUrl=v=>{try{const u=new URL(v);if(u.protocol==='https:'&&['job-boards.greenhouse.io','boards.greenhouse.io','jobs.lever.co'].includes(u.hostname)&&!u.username&&!u.password){u.search='';u.hash='';return u.href;}}catch{}return ''};
const statusText=v=>typeof v==='string'&&/^[A-Z_]{1,50}$/.test(v)?v:'UNKNOWN';
const pending=new Set(['READY_FOR_REVIEW','NEEDS_ATTENTION','HANDOFF_REQUIRED','QUEUED']);
const outcome=(t,r)=>lifecycle(t,r);
const reasonFor=s=>({VERIFICATION_REQUIRED:'Employer receipt unavailable or requires reconciliation. Do not retry blindly.',FAILED:'Conclusive failure recorded.',CANCELLED:'Cancelled before verified submission.',REVIEW_REQUIRED:'Candidate review required.'})[s]||'';
function project(entries,jobs,now=new Date(),timezone='Asia/Kolkata'){
 const rows=Object.fromEntries(TABLES.map(n=>[n,[header(n)]]));
 const seen=Object.fromEntries(TABLES.map(n=>[n,new Set()]));
 const add=(n,a,key=a[0])=>{if(!key||seen[n].has(key))return;seen[n].add(key);if(a.length!==header(n).length)throw Error('Projection header mismatch');rows[n].push(a)};
 for(const j of jobs){
  const url=sourceUrl(j.applyUrl||j.sourceUrl);if(!j.id||!url)continue;
  add('JOB_DISCOVERY',[j.id,text(j.company?.name),text(j.companyId),text(j.title),text(j.description,32000),url,text(j.sourceName),list(j.skills),text(j.experienceRequired),text(j.location),[j.salaryMin,j.salaryMax].filter(x=>x!=null).map(String).join('–')+(j.salaryMin!=null||j.salaryMax!=null?' '+text(j.salaryCurrency):''),date(j.createdAt), 'VERIFIED_SOURCE_ONLY',j.expiresAt&&new Date(j.expiresAt)<=now?'EXPIRED':'CURRENT']);
 }
 const jobIndex=new Map(jobs.map(j=>[j.id,j]));
 for(const e of entries){
  if(e.consent!==true||!e.profile?.isActive||e.profile.role!=='USER')continue;
  const id=e.id, p=e.profile,a=e.account||{},s=a.settings||{},l=e.ledger||{},access=e.access||{},runs=Array.isArray(a.runHistory)?a.runHistory:[],ledgers=Array.isArray(l.reservations)?l.reservations:[],tasks=Array.isArray(a.tasks)?a.tasks:[];
  const limit=access.limits?.monthlyApplications||0,daily=access.limits?.dailyMatches||0,z=l.timezone||timezone;
  const usage=snapshot(l,now,z,access.dailySubmitLimit||0,limit);
  add('USERS',[id,text(p.fullName),text(p.email),list(s.roles),list(s.skills?.length?s.skills:p.skills),text(p.experienceYears??p.experience),list(s.locations),list(s.employmentTypes),[['Internship',p.expectedPackageInternship],['Full time',p.expectedPackageFullTime],['Part time',p.expectedPackagePartTime],['Minimum expected',p.preferences?.minimumSalary!=null?text(p.preferences.minimumSalary)+' '+text(p.preferences.salaryCurrency||'INR'):null]].filter(x=>x[1]!=null).map(x=>x[0]+': '+text(x[1])).join('; '),text(access.planSlug),access.allowed?'PAID_VERIFIED':'NOT_ENTITLED',daily,limit,s.enabled===true&&s.consent===true&&a.adminPaused!==true,date(a.lastRunAt),date(a.nextRunAt),statusText(a.pipeline?.status||'NOT_STARTED')]);
  const byReservation=new Map(ledgers.map(r=>[r.reservationId,r]));const used=new Set();const byDay=new Map();
  const currentDay=day(now,z);const report=d=>{if(!d)return null;if(!byDay.has(d))byDay.set(d,{discovered:0,matched:0,attempted:0,successful:0,failed:0,duplicates:0,pending:0});return byDay.get(d)};
  report(currentDay);
  for(const t of tasks){
   if(!t.key)continue;const r=byReservation.get(t.reservationId);if(r)used.add(r.reservationId);
   const result=outcome(t,r);const j=jobIndex.get(t.jobId);const applied=result==='SUBMITTED'?date(r?.verifiedAt||r?.dispatchedAt):'';
   add('JOB_APPLICATIONS',[id+':'+t.key,id,text(t.company),text(t.companyId||r?.companyId||j?.companyId),text(t.title),text(t.jobId),sourceUrl(t.applicationUrl),text(t.location||j?.location),text(t.employmentType||j?.employmentType),typeof t.score==='number'?t.score:'',t.method==='MANUAL'?'MANUAL':'AGENT',result,applied,result==='SUBMITTED'?safeReference(r?.receipt):'',text(t.resumeVersion),reasonFor(result),date(r?.updatedAt||t.updatedAt)]);
   if(pending.has(t.state))report(currentDay).pending++;
  }
  for(const r of ledgers){
   const result=outcome({},r);const j=jobIndex.get(r.jobId);
   if(!used.has(r.reservationId)&&r.reservationId)add('JOB_APPLICATIONS',[id+':reservation:'+r.reservationId,id,text(j?.company?.name||r.companyName),text(r.companyId),text(j?.title),text(r.jobId),sourceUrl(r.applicationUrl),text(j?.location),text(j?.employmentType),'','AGENT',result,result==='SUBMITTED'?date(r.verifiedAt||r.dispatchedAt):'',result==='SUBMITTED'?safeReference(r.receipt):'','',reasonFor(result),date(r.updatedAt||r.createdAt)]);
   if(r.dispatchedAt){const d=report(day(r.dispatchedAt,z));if(d){d.attempted++;if(r.state==='VERIFIED_SUBMITTED')d.successful++;if(r.state==='FAILED_CONCLUSIVE')d.failed++;}}
  }
  const allRuns=[...runs];if(a.pipeline&&!allRuns.some(r=>r.id===a.pipeline.id))allRuns.push(a.pipeline);
  for(const run of allRuns){if(!run.id)continue;const d=report(day(run.startedAt,z));if(d){d.discovered+=integer(run.considered);d.matched+=integer(run.matched);d.duplicates+=integer(run.duplicatesSkipped);}
   add('AUTOMATION_QUEUE',[id+':'+run.id,id,date(run.startedAt),'',statusText(run.status),'',date(run.startedAt),date(run.finishedAt),run.status==='RETRY_SCHEDULED'?'Preparation interrupted; retry pending.':'']);
   for(const [i,stage] of (run.stages||[]).entries()){
    const action=statusText(stage.name);add('AUTOMATION_LOGS',[id+':'+run.id+':'+i,run.id,id,'APPLICATION_AGENT',action,statusText(run.status),'',date(stage.at)]);
   }
  }
  if(a.nextRunAt&&s.enabled===true)add('AUTOMATION_QUEUE',[id+':next',id,date(a.nextRunAt),'','SCHEDULED_NEXT',integer(a.runAttempts),'','','']);
  for(const [d,v] of byDay)add('DAILY_REPORTS',[d,id,v.discovered,v.matched,v.attempted,v.successful,v.failed,v.duplicates,v.pending,d===currentDay&&limit?Math.max(0,limit-usage.monthlyAttempted-usage.monthlyReserved):''],d+':'+id);
 }
 // Stabilize row identity and digest; no untrusted strings become formulas.
 for(const table of TABLES){const head=rows[table].shift();rows[table].sort((x,y)=>String(x[0]).localeCompare(String(y[0]))||String(x[1]).localeCompare(String(y[1])));rows[table].unshift(head);}
 const count=TABLES.reduce((n,t)=>n+rows[t].length,0);
 if(count>25000)throw Error('Projection exceeds configured safety bound; no truncated sync performed.');
 const digest=createHash('sha256').update(JSON.stringify(rows)).digest('hex');
 return {rows,digest,count};
}
module.exports={HEADERS,TABLES,header,project,sourceUrl};
