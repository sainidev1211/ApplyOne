'use strict';
const {randomUUID}=require('node:crypto');
const {safeUrl}=require('./agent-core.js');
// Per-user document: all reservation identities, quota debits, and transition
// histories are changed with the same Mongo revision CAS. A separate indexed
// blocking claim gates dispatch; crash gaps hold rather than release uncertainty.
const BLOCKING=new Set(['RESERVED','DISPATCHING','VERIFIED_SUBMITTED','UNCERTAIN','SUBMITTING','USER_REPORTED']);
const TERMINAL=new Set(['VERIFIED_SUBMITTED','UNCERTAIN','FAILED_CONCLUSIVE','CANCELLED']);
const LIMIT=2000;
const normalize=v=>String(v??'').trim().toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim().slice(0,250);
const bounded=(v,n=250)=>typeof v==='string'?v.trim().slice(0,n):'';
function identity(value={}){
 const companyId=bounded(value.companyId,100),companyName=normalize(value.companyName||value.company?.name||value.company);
 const jobId=bounded(value.jobId,100);
 const raw=safeUrl(value.applicationUrl||value.jobUrl);
 let url=null;
 if(raw){const u=new URL(raw);u.search='';if(u.hostname==='boards.greenhouse.io')u.hostname='job-boards.greenhouse.io';u.pathname=u.pathname.replace(/\/apply\/?$/,'').replace(/\/$/,'');url=u.toString();}
 return {companyId,companyName,jobId,applicationUrl:url};
}
function same(a,b){
 return !!((a.companyId&&b.companyId&&a.companyId===b.companyId)||(a.companyName&&b.companyName&&a.companyName===b.companyName)||(a.jobId&&b.jobId&&a.jobId===b.jobId)||(a.applicationUrl&&b.applicationUrl&&a.applicationUrl===b.applicationUrl));
}
function period(date,timezone){
 try{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return {day:`${p.year}-${p.month}-${p.day}`,month:`${p.year}-${p.month}`};
 }catch{throw Error('Invalid automation quota timezone.');}
}
function limits(daily,monthly){return Number.isSafeInteger(daily)&&daily>=1&&daily<=100&&Number.isSafeInteger(monthly)&&monthly>=1&&monthly<=3000;}
function validWindow(window,now){return !window||(window.start instanceof Date&&window.end instanceof Date&&window.start<=now&&now<window.end&&window.end-window.start===86400000);}
function snapshot(doc,now,timezone,dailyLimit,monthlyLimit,window){
 const p=period(now,timezone), inPaidWindow=(d,row)=>window?d>=window.start&&d<window.end&&row.window&&+row.window.start===+window.start&&+row.window.end===+window.end:period(d,timezone).month===p.month;let dailyAttempted=0,monthlyAttempted=0,dailyVerified=0,monthlyVerified=0,dailyReserved=0,monthlyReserved=0;
 for(const r of doc?.reservations||[]){
  if(r.dispatchedAt){const d=period(new Date(r.dispatchedAt),timezone);if(d.day===p.day)dailyAttempted++;if(inPaidWindow(new Date(r.dispatchedAt),r))monthlyAttempted++;}
  if(r.state==='VERIFIED_SUBMITTED'&&r.dispatchedAt){const d=period(new Date(r.dispatchedAt),timezone);if(d.day===p.day)dailyVerified++;if(inPaidWindow(new Date(r.dispatchedAt),r))monthlyVerified++;}
  if(r.state==='RESERVED'){const d=period(new Date(r.createdAt),timezone);if(d.day===p.day)dailyReserved++;if(inPaidWindow(new Date(r.createdAt),r))monthlyReserved++;}
 }
 return {dailyAttempted,monthlyAttempted,dailyVerified,monthlyVerified,dailyReserved,monthlyReserved,dailyLimit,monthlyLimit};
}
class AutomationLedger{
 constructor(connection,{clock=()=>new Date()}={}){this.store=connection.collection('application_automation_ledgers');this.claims=connection.collection('application_automation_reservations');this.clock=clock;}
 async init(){// Unique per-user quota/reservation aggregate. No Mongo transactions needed.
  await this.store.createIndex({userId:1},{unique:true});
  await this.claims.createIndex({userId:1,companyKey:1},{unique:true,partialFilterExpression:{blocking:true},name:'unique_blocking_user_company'});
  await this.claims.createIndex({userId:1,jobKey:1},{unique:true,partialFilterExpression:{blocking:true},name:'unique_blocking_user_job'});
 }
 async ensure(userId,timezone){
  if(typeof userId!=='string'||!userId||userId.length>250)throw Error('Invalid user identifier.');
  period(this.clock(),timezone);
  try{await this.store.updateOne({_id:userId},{$setOnInsert:{_id:userId,userId,timezone,revision:0,reservations:[]}},{upsert:true});}catch(e){if(e.code!==11000)throw e;}
 }
 async usage(userId,{timezone='Asia/Kolkata',dailyLimit=0,monthlyLimit=0,window}={}){
  const doc=await this.store.findOne({_id:userId});return snapshot(doc,this.clock(),doc?.timezone||timezone,dailyLimit,monthlyLimit,window);
 }
 async getReservation(userId,reservationId){
  const doc=await this.store.findOne({_id:userId});const r=doc?.reservations?.find(x=>x.reservationId===reservationId);
  if(!r)return null;
  // A stale blocking claim may safely be retired only when the authoritative
  // CAS ledger conclusively ended before dispatch or confirmed no submission.
  if(['CANCELLED','FAILED_CONCLUSIVE'].includes(r.state))await this.releaseClaim(userId,reservationId,r.state).catch(()=>{});
  const claim=await this.claims.findOne({_id:reservationId,userId,blocking:true});
  return {reservationId:r.reservationId,state:r.state,createdAt:r.createdAt,updatedAt:r.updatedAt||null,dispatchedAt:r.dispatchedAt||null,receipt:r.receipt||null,claimPresent:!!claim};
 }
 async releaseClaim(userId,reservationId,state){
  // Only invoke after an authoritative terminal ledger transition.
  if(!['CANCELLED','FAILED_CONCLUSIVE'].includes(state))return;
  return this.claims.updateOne({_id:reservationId,userId,blocking:true},{$set:{blocking:false,releasedAt:this.clock(),releaseState:state}});
 }
 async recover(userId,{staleMs=15*60*1000}={}){
  // This is user-scoped and does not probe the employer or attempt a retry.
  const ageMs=Math.max(15*60*1000,Number.isFinite(staleMs)?staleMs:15*60*1000);
  const cutoff=new Date(this.clock().getTime()-ageMs);
  const doc=await this.store.findOne({_id:userId});
  if(!doc)return {cancelled:0,released:0,held:0};
  let cancelled=0,released=0;
  for(const r of doc.reservations.filter(r=>r.state==='RESERVED'&&!r.dispatchedAt&&new Date(r.createdAt)<cutoff).slice(0,25)){
   const result=await this.transition({userId,reservationId:r.reservationId,state:'CANCELLED',reason:'Stale pre-dispatch reservation; no dispatch was authorized.'});
   if(result.ok)cancelled++;
  }
  // A crash after authoritative terminal settlement may leave a stale indexed
  // claim. Release only same-user exact IDs whose immutable terminal state allows it.
  // Batch the updates rather than scanning or touching other users' claims.
  for(const state of ['CANCELLED','FAILED_CONCLUSIVE']){
   const ids=doc.reservations.filter(r=>r.state===state).map(r=>r.reservationId);
   if(ids.length){
    const result=await this.claims.updateMany({userId,_id:{$in:ids},blocking:true},{$set:{blocking:false,releasedAt:this.clock(),releaseState:state}});
    released+=result.modifiedCount||0;
   }
  }
  return {cancelled,released,held:doc.reservations.filter(r=>['DISPATCHING','UNCERTAIN','VERIFIED_SUBMITTED'].includes(r.state)).length};
 }
 async reserve({userId,companyId,companyName,companyDomain,jobId,applicationUrl,dailyLimit,monthlyLimit,window,manualTasks=[],timezone='Asia/Kolkata'}={}){
  const id=identity({companyId,companyName,jobId,applicationUrl});
  // Domain alone is never an identity: ATS and conglomerate domains may span independent employers.
  if(!id.companyId&&!id.companyName)return {ok:false,reason:'MISSING_COMPANY'};
  if(!id.jobId&&!id.applicationUrl)return {ok:false,reason:'MISSING_JOB'};
  if(!limits(dailyLimit,monthlyLimit)||!validWindow(window,this.clock()))return {ok:false,reason:'INVALID_QUOTA'};
  if(!Array.isArray(manualTasks))return {ok:false,reason:'INVALID_HISTORY'};
  if(manualTasks.some(t=>(!t.state||BLOCKING.has(t.state))&&same(identity(t),id)))return {ok:false,reason:'EXISTING_APPLICATION'};
  await this.ensure(userId,timezone);
  for(let i=0;i<12;i++){
   const doc=await this.store.findOne({_id:userId}),now=this.clock();
   if(!doc||doc.timezone!==timezone)return {ok:false,reason:'TIMEZONE_LOCKED'};
   if(doc.reservations.length>=LIMIT)return {ok:false,reason:'LEDGER_CAPACITY'};
   if(doc.reservations.some(r=>BLOCKING.has(r.state)&&same(r,id)))return {ok:false,reason:'DUPLICATE_COMPANY_OR_JOB'};
   if(!validWindow(window,now))return {ok:false,reason:'PAID_WINDOW_EXPIRED'};
   const u=snapshot(doc,now,timezone,dailyLimit,monthlyLimit,window);
   if(u.dailyAttempted+u.dailyReserved>=dailyLimit||u.monthlyAttempted+u.monthlyReserved>=monthlyLimit)return {ok:false,reason:'QUOTA_EXHAUSTED'};
   const reservationId=randomUUID(),companyKey=id.companyId?'id:'+id.companyId:'name:'+id.companyName,jobKey=id.jobId?'id:'+id.jobId:'url:'+id.applicationUrl,row={reservationId,...id,companyKey,jobKey,dailyLimit,monthlyLimit,...(window?{window}:{}),state:'RESERVED',createdAt:now,history:[{state:'RESERVED',at:now}]};
   const result=await this.store.updateOne({_id:userId,revision:doc.revision},{$push:{reservations:row},$inc:{revision:1}});
   if(result.modifiedCount){
    // A single insert atomically claims BOTH compound indexes. No dispatch
    // may proceed until the exact claim exists. An ambiguous write is resolved
    // by cancelling the authoritative pre-dispatch reservation (or failing closed).
    try{
     await this.claims.insertOne({_id:reservationId,userId,companyKey,jobKey,blocking:true,createdAt:now});
     // A very late insert might race with stale cleanup. Never return a dispatchable
     // reservation unless it remains RESERVED after the claim was created.
     const latest=await this.store.findOne({_id:userId}),current=latest?.reservations?.find(x=>x.reservationId===reservationId);
     if(current?.state!=='RESERVED'){
      if(['CANCELLED','FAILED_CONCLUSIVE'].includes(current?.state))await this.releaseClaim(userId,reservationId,current.state).catch(()=>{});
      return {ok:false,reason:'RESERVATION_NO_LONGER_ACTIVE'};
     }
     return {ok:true,reservationId};
    }catch(e){
     try{await this.transition({userId,reservationId,state:'CANCELLED',reason:'Indexed reservation claim did not complete.'});}catch{}
     return {ok:false,reason:e.code===11000?'DUPLICATE_INDEXED_CLAIM':'INDEX_CLAIM_UNCERTAIN'};
    }
   }
  }
  return {ok:false,reason:'CONCURRENT_UPDATE'};
 }
 async transition({userId,reservationId,state,receipt,reason}={}){
  if(!['DISPATCHING','VERIFIED_SUBMITTED','UNCERTAIN','FAILED_CONCLUSIVE','CANCELLED'].includes(state))return {ok:false,reason:'INVALID_STATE'};
  for(let i=0;i<12;i++){
   const doc=await this.store.findOne({_id:userId});const idx=doc?.reservations?.findIndex(r=>r.reservationId===reservationId)??-1;
   if(idx<0)return {ok:false,reason:'NOT_FOUND'};
   const r=doc.reservations[idx],now=this.clock();
   // A repeated transition is never permission to dispatch another POST.
   if(r.state===state){
    if(['CANCELLED','FAILED_CONCLUSIVE'].includes(state))await this.releaseClaim(userId,reservationId,state).catch(()=>{});
    return {ok:false,state:r.state,reason:'ALREADY_TRANSITIONED'};
   }
   if(TERMINAL.has(r.state)||!(r.state==='RESERVED'&&['DISPATCHING','CANCELLED'].includes(state)||r.state==='DISPATCHING'&&['VERIFIED_SUBMITTED','UNCERTAIN','FAILED_CONCLUSIVE'].includes(state)))return {ok:false,state:r.state,reason:'INVALID_TRANSITION'};
   if(state==='CANCELLED'&&r.dispatchedAt)return {ok:false,state:r.state,reason:'DISPATCH_EVIDENCE_PRESENT'};
   if(state==='VERIFIED_SUBMITTED'&&!bounded(receipt,300))return {ok:false,state:r.state,reason:'RECEIPT_REQUIRED'};
   if(state==='FAILED_CONCLUSIVE'&&!bounded(reason,250))return {ok:false,state:r.state,reason:'CONCLUSIVE_REASON_REQUIRED'};
   if(state==='DISPATCHING'){
    const claim=await this.claims.findOne({_id:reservationId,userId,companyKey:r.companyKey,jobKey:r.jobKey,blocking:true});
    if(!claim||!r.companyKey||!r.jobKey)return {ok:false,state:r.state,reason:'INDEX_CLAIM_MISSING'};
    // Reservations crossing a period boundary must be explicitly cancelled and
    // re-reserved under that period. This avoids overbooking at midnight.
    if(period(now,doc.timezone).day!==period(new Date(r.createdAt),doc.timezone).day)return {ok:false,state:r.state,reason:'RESERVATION_PERIOD_EXPIRED'};
    if(!validWindow(r.window,now))return {ok:false,state:r.state,reason:'PAID_WINDOW_EXPIRED'};
    const u=snapshot(doc,now,doc.timezone,r.dailyLimit,r.monthlyLimit,r.window);
    if(u.dailyAttempted>=r.dailyLimit||u.monthlyAttempted>=r.monthlyLimit)return {ok:false,state:r.state,reason:'QUOTA_EXHAUSTED'};
   }
   const at={state,at:now,...(bounded(reason,250)?{reason:bounded(reason,250)}:{}),...(state==='VERIFIED_SUBMITTED'?{receipt:bounded(receipt,300)}:{})};
   const updated={...r,state,updatedAt:now,history:[...r.history,at],...(state==='DISPATCHING'?{dispatchedAt:now}:{}),...(state==='VERIFIED_SUBMITTED'?{receipt:at.receipt,verifiedAt:now}:{})};
   const result=await this.store.updateOne({_id:userId,revision:doc.revision,[`reservations.${idx}.reservationId`]:reservationId,[`reservations.${idx}.state`]:r.state},{$set:{[`reservations.${idx}`]:updated},$inc:{revision:1}});
   if(result.modifiedCount){
    // Marking the ledger terminal comes first: crash between these writes can
    // only hold a stale claim, never permit a duplicate or speculative release.
    if(['CANCELLED','FAILED_CONCLUSIVE'].includes(state))await this.releaseClaim(userId,reservationId,state).catch(()=>{});
    return {ok:true,state};
   }
  }
  return {ok:false,reason:'CONCURRENT_UPDATE'};
 }
}
module.exports={AutomationLedger,identity,same,period,snapshot};
