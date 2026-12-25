'use strict';
const { createHash } = require('node:crypto');
const { safeUrl } = require('./agent-core.js');
const ALLOWED = new Set(['SUBMITTED','INTERVIEW','OFFER','REJECTED','WITHDRAWN']);
const HOSTS = new Set(['jobs.lever.co','job-boards.greenhouse.io','boards.greenhouse.io']);
const protectedStates = new Set(['VERIFIED_SUBMITTED','SUBMITTING','UNCERTAIN']);
const sha = value => createHash('sha256').update(value).digest('hex');
function text(value,label,max,required=false) {
  if (value === undefined || value === null || value === '') {
    if(required) throw Error(`${label} is required.`);
    return '';
  }
  if(typeof value !== 'string') throw Error(`${label} must be text.`);
  const cleaned=value.trim();
  if((required&&!cleaned)||cleaned.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(cleaned))
    throw Error(`${label} must be ${required?'1':'0'}–${max} characters.`);
  return cleaned;
}
const roleIdentity=(company,title)=>[company,title].map(s=>String(s||'').trim().toLowerCase().replace(/\s+/g,' ')).join('|');
function officialUrl(value) {
  if(!value) return null;
  const normalized=safeUrl(value);
  if(!normalized||normalized.length>1000) return null;
  const u=new URL(normalized);
  if(!HOSTS.has(u.hostname)||u.port) return null;
  const parts=u.pathname.split('/').filter(Boolean);
  if(u.hostname==='jobs.lever.co'){
    if(parts.length<2||parts.length>3||!/^[a-z0-9_-]+$/i.test(parts[0])||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parts[1])||(parts.length===3&&parts[2]!=='apply'))return null;
    u.pathname=`/${parts[0]}/${parts[1]}`;
  }else{
    if(parts.length!==3||parts[1]!=='jobs'||!/^[a-z0-9_-]+$/i.test(parts[0])||!/^\d+$/.test(parts[2]))return null;
    u.hostname='job-boards.greenhouse.io';u.pathname=`/${parts[0]}/jobs/${parts[2]}`;
  }
  u.search='';return u.toString();
}
function validateManual(body={},job,now=new Date()){
  if(!body||body.confirmed!==true)throw Error('Confirm that you submitted this application yourself.');
  const company=text(job?job.company?.name:body.company,'Company',250,true),title=text(job?job.title:body.title,'Role',250,true),location=text(job?job.location:body.location,'Location',250);
  if(job&&(!['LEVER','GREENHOUSE'].includes(job.sourceName)||!officialUrl(job.applyUrl)||job.deletedAt))throw Error('This is not an eligible employer listing.');
  const raw=job?job.applyUrl:text(body.applicationUrl,'Official employer link',1000),applicationUrl=officialUrl(raw);
  if(raw&&!applicationUrl)throw Error('Use an official Greenhouse or Lever posting link, or leave the link blank.');
  let appliedAt=now;
  if(body.appliedAt!==undefined&&body.appliedAt!==''&&body.appliedAt!==null){
    if(typeof body.appliedAt!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T[^\s]+)?$/.test(body.appliedAt))throw Error('Enter a valid application date.');
    appliedAt=new Date(body.appliedAt);
    if(!Number.isFinite(appliedAt.getTime())||appliedAt.getTime()<Date.UTC(2000,0,1)||appliedAt.getTime()>now.getTime()+300000)throw Error('Application date must be between 2000 and now.');
  }
  return {company,title,location,applicationUrl,jobId:job?String(job.id):null,sourceName:job?job.sourceName:'Manual entry',appliedAt,notes:text(body.notes,'Notes',500),reportedReceipt:text(body.receipt,'Confirmation reference',300)};
}
function sameApplication(a,b){
  if(a.jobId&&b.jobId&&String(a.jobId)===String(b.jobId))return true;
  const au=officialUrl(a.applicationUrl),bu=officialUrl(b.applicationUrl);
  if(au&&bu)return au===bu;
  return roleIdentity(a.company,a.title)===roleIdentity(b.company,b.title);
}
function nextAction(status){return ({SUBMITTED:'Check your email or employer portal for a response.',INTERVIEW:'Prepare for the interview and confirm next steps with the employer.',OFFER:'Review the offer and deadlines yourself.',REJECTED:'No further follow-up required; find another opportunity.',WITHDRAWN:'Application marked withdrawn by you.'})[status]||'Check the employer portal.';}
function makeManual(input,existing,now=new Date()){
  if(existing&&protectedStates.has(existing.state))throw Error('This application has a verified or uncertain API submission. It cannot be overwritten by manual tracking.');
  if(existing?.state==='USER_REPORTED')return existing;
  return {key:existing?.key||sha(input.applicationUrl||`manual:${roleIdentity(input.company,input.title)}`),...input,jobId:input.jobId||existing?.jobId||null,applicationUrl:input.applicationUrl||officialUrl(existing?.applicationUrl),
    sourceName:input.sourceName==='Manual entry'&&existing?existing.sourceName:input.sourceName,
    method:'MANUAL',state:'USER_REPORTED',manualStatus:'SUBMITTED',reason:'You reported submitting this application yourself. No independent employer confirmation.',
    nextAction:nextAction('SUBMITTED'),reportedAt:now,createdAt:existing?.createdAt||now,updatedAt:now,attempts:0,matched:[],missing:[],roleMatches:[],score:null,history:[{status:'SUBMITTED',at:now}]};
}
function updateManual(task,body,now=new Date()){
  if(task.state!=='USER_REPORTED'||protectedStates.has(task.state))throw Error('Only self-reported manual applications can be updated here.');
  if(body?.confirmed!==true||!ALLOWED.has(body.status))throw Error('Confirm a valid status that you observed yourself.');
  const notes=body.notes===undefined?(task.notes||''):text(body.notes,'Notes',500);
  if(task.manualStatus===body.status&&(task.notes||'')===notes)return task;
  const history=Array.isArray(task.history)?task.history.slice(-29):[{status:'SUBMITTED',at:task.reportedAt||task.createdAt}];
  if((task.manualStatus||'SUBMITTED')!==body.status)history.push({status:body.status,at:now});
  return {...task,method:'MANUAL',manualStatus:body.status,notes,history,updatedAt:now,nextAction:nextAction(body.status)};
}
module.exports={officialUrl,validateManual,sameApplication,makeManual,updateManual,roleIdentity,nextAction,protectedStates};
