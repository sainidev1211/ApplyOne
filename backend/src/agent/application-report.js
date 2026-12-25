'use strict';
// Status projection shared by authenticated candidate/admin reports. Legacy
// UI states remain intact; evidence determines the canonical lifecycle.
const LEGACY={QUEUED:'MATCHED',READY_FOR_REVIEW:'REVIEW_REQUIRED',HANDOFF_REQUIRED:'REVIEW_REQUIRED',NEEDS_ATTENTION:'REVIEW_REQUIRED',SUBMITTING:'VERIFICATION_REQUIRED',VERIFIED_SUBMITTED:'VERIFICATION_REQUIRED',UNCERTAIN:'VERIFICATION_REQUIRED',CANCELLED:'CANCELLED',USER_REPORTED:'USER_REPORTED'};
const LEDGER={RESERVED:'RESERVED',DISPATCHING:'SUBMITTING',UNCERTAIN:'VERIFICATION_REQUIRED',FAILED_CONCLUSIVE:'FAILED',CANCELLED:'CANCELLED'};
const RECRUITER={INTERVIEW:'INTERVIEW_SCHEDULED',INTERVIEW_SCHEDULED:'INTERVIEW_SCHEDULED',REJECTED:'REJECTED',OFFER:'OFFER_RECEIVED',OFFER_RECEIVED:'OFFER_RECEIVED',RESPONSE_RECEIVED:'RESPONSE_RECEIVED'};
const str=(v,max=250)=>typeof v==='string'?v.slice(0,max):null;
const date=v=>{if(!v)return null;const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString():null};
function lifecycle(task={},reservation){
 if(reservation?.state==='VERIFIED_SUBMITTED')return reservation.receipt?'SUBMITTED':'VERIFICATION_REQUIRED';
 if(reservation?.state==='CANCELLED'&&['HANDOFF_REQUIRED','NEEDS_ATTENTION','READY_FOR_REVIEW'].includes(task.state))return 'REVIEW_REQUIRED';
 if(reservation&&LEDGER[reservation.state])return LEDGER[reservation.state];
 return LEGACY[task.state]||'UNKNOWN';
}
function reportApplications(userId,tasks=[],reservations=[]){
 const rs=new Map(reservations.map(r=>[r.reservationId,r])),used=new Set(),rows=[];
 function row(t,r){
  const status=lifecycle(t,r),method=t.method==='MANUAL'||t.state==='USER_REPORTED'?'MANUAL':'AGENT';
  const history=[];
  for(const h of t.lifecycleHistory||[])if(typeof h.status==='string'&&date(h.at))history.push({status:str(h.status,60),at:date(h.at),evidence:'WORKFLOW'});
  for(const h of r?.history||[])if(date(h.at)&&typeof h.state==='string')history.push({status:h.state==='VERIFIED_SUBMITTED'?'SUBMITTED':LEDGER[h.state]||h.state,at:date(h.at),evidence:'LEDGER'});
  if(!history.length&&date(r?.updatedAt||t.updatedAt))history.push({status,at:date(r?.updatedAt||t.updatedAt),evidence:'CURRENT_STATE'});
  history.sort((a,b)=>a.at.localeCompare(b.at));
  return {applicationId:t.key||r?.reservationId,userId,company:str(t.company||r?.companyName),companyId:str(r?.companyId||t.companyId),position:str(t.title),jobId:str(t.jobId||r?.jobId),jobUrl:str(t.applicationUrl||r?.applicationUrl,2000),location:str(t.location),employmentType:str(t.employmentType),matchScore:Number.isFinite(t.score)?t.score:null,applicationMethod:method,status,appliedAt:status==='SUBMITTED'?date(r.verifiedAt||r.dispatchedAt):method==='MANUAL'?date(t.appliedAt):null,verificationReference:status==='SUBMITTED'?str(r.receipt,120):null,resumeVersion:typeof t.resumeVersion==='number'||typeof t.resumeVersion==='string'?t.resumeVersion:null,recruiterStatus:method==='MANUAL'?RECRUITER[t.manualStatus]||null:null,recruiterStatusSource:method==='MANUAL'&&RECRUITER[t.manualStatus]?'USER_REPORTED':null,lastUpdatedAt:date(r?.updatedAt||t.updatedAt),history};
 }
 for(const t of tasks){if(!t.key)continue;const r=rs.get(t.reservationId);if(r)used.add(r.reservationId);rows.push(row(t,r));}
 for(const r of reservations)if(r.reservationId&&!used.has(r.reservationId))rows.push(row({},r));
 return rows.sort((a,b)=>(b.lastUpdatedAt||'').localeCompare(a.lastUpdatedAt||''));
}
module.exports={lifecycle,reportApplications};
