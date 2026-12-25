'use strict';
const {
  Module,
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  UseGuards,
  Injectable,
  Inject,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  NotFoundException,
  Logger,
} = require('@nestjs/common');
const { InjectConnection } = require('@nestjs/mongoose');
const { Cron } = require('@nestjs/schedule');
const { randomUUID } = require('node:crypto');
const { PrismaService } = require('../database/prisma.service.js');
const { JwtAuthGuard } = require('../auth/guards/jwt-auth.guard.js');
const core = require('./agent-core.js');
const { entitlement, usageWindow, sameAccess } = require('./entitlement.js');
const { AutomationLedger } = require('./automation-ledger.js');
const {WorkerLease}=require('./worker-lease.js');
const {HeadlessWorker}=require('./headless-worker.js');
const {embeddedScheduleEnabled}=require('./worker-role.js');
const {reportApplications}=require('./application-report.js');
const {validateVerifiedEligibility}=require('./verified-eligibility.js');
const {readResumeEvidence}=require('./resume-evidence.js');
const {TaskArchive,loadArchivedTasks,merge}=require('./task-archive.js');
const {CompanyIdentityRegistry}=require('./company-identity.js');
const timezone=()=>{const z=process.env.AGENT_TIMEZONE||'Asia/Kolkata';try{new Intl.DateTimeFormat('en',{timeZone:z});return z;}catch{return 'Asia/Kolkata';}};
const minimumMatchScore=()=>{const n=Number(process.env.AGENT_MIN_MATCH_SCORE||70);return Number.isInteger(n)&&n>=0&&n<=100?n:70;};
const runInterval=()=>{const n=Number(process.env.AGENT_RUN_INTERVAL_MINUTES||60);return Number.isInteger(n)&&n>=15&&n<=1440?n:60;};
const dailySubmitLimit=()=>{const n=Number(process.env.AGENT_DAILY_SUBMIT_LIMIT||5);return Number.isInteger(n)&&n>=1&&n<=10?n:5;};
const historicTasks=(profile)=> (profile?.dashboardData?.applications||[]).filter(a=>a.company).map(a=>({company:a.company,title:a.jobTitle,jobId:a.jobReference,applicationUrl:a.jobUrl,state:'USER_REPORTED'}));
const BACKGROUND_NOTICE='basic-greenhouse-v1';
const backgroundEnabled=()=>process.env.AGENT_ALLOW_BACKGROUND_SUBMISSIONS==='true'&&process.env.AGENT_ALLOW_LIVE_SUBMISSIONS==='true';
const historyPush=pipeline=>({runHistory:{$each:[pipeline],$slice:-30}});

const manual = require('./manual-core.js');
const assist = require('./form-assist-core.js');
const retrieval = require('./retrieval.js');
const greenhouse = require('./greenhouse-submit.js');
const {belongsToBoard}=require('../job-import/provider-core.js');
const {
  DriveArchiveModule,
  DriveArchiveService,
} = require('../drive-archive/drive-archive.module.js');
const defaults = {
  enabled: false,
  consent: false,
  roles: [],
  skills: [],
  locations: [],
  employmentTypes: ['INTERNSHIP'],
  remoteModes: ['REMOTE', 'HYBRID', 'ONSITE'],
  dailyLimit: 5,
};
const nowDay = (now) => {const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone(),year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);const part=k=>parts.find(p=>p.type===k).value;return part('year')+'-'+part('month')+'-'+part('day');};
const publicState = (doc) => ({
  settings: doc?.settings || defaults,
  tasks: [...(doc?.tasks || [])]
    .reverse()
    .map((t) => ({ ...t, method: t.method || (t.state === 'USER_REPORTED' ? 'MANUAL' : 'AGENT'), apiAvailable: t.state !== 'USER_REPORTED' && t.method !== 'MANUAL' && !!greenhouse.target(t) })),
  todayPrepared: doc?.day === nowDay(new Date()) ? doc.count : 0,
  submissionMode: 'REVIEW_REQUIRED',
  backgroundAuthorization:{enabled:doc?.backgroundAuthorization?.enabled===true,firstName:doc?.backgroundAuthorization?.firstName||'',lastName:doc?.backgroundAuthorization?.lastName||'',noticeVersion:BACKGROUND_NOTICE,authorizedAt:doc?.backgroundAuthorization?.authorizedAt||null,serverEnabled:backgroundEnabled()},
  nextRunAt: doc?.nextRunAt || null,
  pipeline: doc?.pipeline || null,
  scheduler: {
    lastRunAt: doc?.lastRunAt || null,
    manualAvailableAt: doc?.lastRunAt ? new Date(new Date(doc.lastRunAt).getTime()+core.MANUAL_COOLDOWN_MS) : null,
    retryNotBefore: doc?.retryNotBefore || null,
    consecutiveFailures: doc?.consecutiveFailures || 0,
    runAttempts: doc?.runAttempts || 0,
    recoveredRuns: doc?.recoveredRuns || 0,
    leaseExpiresAt: doc?.leaseUntil || null,
    processConcurrencyLimit: core.AGENT_CONCURRENCY,
  },
});
class AgentService {
  constructor(connection, prisma, archive) {
    this.connection = connection;
    this.control=connection.collection('application_agent_control');
    this.ledger=new AutomationLedger(connection);
    this.workerLease=new WorkerLease(connection);
    this.taskArchive=new TaskArchive(connection);
    this.companyIdentity=new CompanyIdentityRegistry(connection,prisma);
    this.accounts = connection.collection('application_agent_accounts');
    this.users = connection.collection('users');
    this.prisma = prisma;
    this.archive = archive;
    this.logger = new Logger('ApplicationAgent');
    // One process-local capacity budget shared by scheduled and manual requests.
    // Mongo worker and account leases enforce a global preparation limit of one.
    this.activeRuns = new Map();
    this.tickRunning = false;
  }
  async markSheetDirty(){
    if(process.env.OPERATIONAL_SHEETS_ENABLED!=='true')return;
    try{await this.connection.collection('operational_sheets_outbox').updateOne({_id:'authoritative-operational-projection'},{$set:{nextAt:new Date()},$inc:{generation:1}},{upsert:true});}catch{this.logger.warn('Operational projection dirty event unavailable; periodic reconciliation will repair.');}
  }
  async onModuleInit() {
    await this.ledger.init();
    await this.taskArchive.init();
    await this.accounts.createIndex('userId', { unique: true });
    await this.accounts.createIndex({ 'settings.enabled': 1, 'settings.consent': 1, nextRunAt: 1 });
  }
  requireCandidate(req) {
    if (req.user.role !== 'USER')
      throw new ForbiddenException(
        'Only candidates can operate an application agent.',
      );
    return req.user.id;
  }
  async getControl(){
    try {const doc=await this.control.findOne({_id:'global'});
      return {paused:doc?.paused===true,dryRun:doc?.dryRun!==false||process.env.AGENT_ALLOW_LIVE_SUBMISSIONS!=='true',liveAllowed:process.env.AGENT_ALLOW_LIVE_SUBMISSIONS==='true',timezone:timezone(),dailySubmitLimit:dailySubmitLimit(),runIntervalMinutes:Number.isInteger(doc?.runIntervalMinutes)&&doc.runIntervalMinutes>=15&&doc.runIntervalMinutes<=1440?doc.runIntervalMinutes:runInterval(),minimumMatchScore:Number.isInteger(doc?.minimumMatchScore)&&doc.minimumMatchScore>=0&&doc.minimumMatchScore<=100?doc.minimumMatchScore:minimumMatchScore()};
    }catch{return {paused:true,dryRun:true,liveAllowed:false,timezone:timezone(),dailySubmitLimit:dailySubmitLimit(),runIntervalMinutes:runInterval(),minimumMatchScore:minimumMatchScore()};}
  }
  async setControl(body,actor){
    if(typeof body?.paused!=='boolean'||typeof body?.dryRun!=='boolean')throw new BadRequestException('Explicit pause and dry-run booleans required.');
    if(body.dryRun===false&&process.env.AGENT_ALLOW_LIVE_SUBMISSIONS!=='true')throw new BadRequestException('Live submission is disabled by server configuration; keep dry run enabled until authorized integrations are verified.');
    if(body.minimumMatchScore!==undefined&&(!Number.isInteger(body.minimumMatchScore)||body.minimumMatchScore<0||body.minimumMatchScore>100))throw new BadRequestException('Minimum match score must be an integer 0–100.');
    if(body.runIntervalMinutes!==undefined&&(!Number.isInteger(body.runIntervalMinutes)||body.runIntervalMinutes<15||body.runIntervalMinutes>1440))throw new BadRequestException('Run interval must be 15–1440 minutes.');
    await this.control.updateOne({_id:'global'},{$set:{paused:body.paused,dryRun:body.dryRun,...(body.minimumMatchScore!==undefined?{minimumMatchScore:body.minimumMatchScore}:{}),...(body.runIntervalMinutes!==undefined?{runIntervalMinutes:body.runIntervalMinutes}:{}),updatedAt:new Date(),updatedBy:actor}},{upsert:true});
    return this.getControl();
  }
  async setUserPause(userId,body,actor){
    if(typeof userId!=='string'||!userId||userId.length>250||typeof body?.paused!=='boolean')throw new BadRequestException('Candidate ID and explicit pause boolean required.');
    const user=await this.users.findOne({_id:userId,role:'USER',isActive:true},{projection:{_id:1}});
    if(!user)throw new NotFoundException('Active candidate not found.');
    const now=new Date();
    await this.accounts.updateOne({userId},{$set:{adminPaused:body.paused,adminPauseUpdatedAt:now,adminPauseUpdatedBy:actor,updatedAt:now},$setOnInsert:{userId,settings:defaults,tasks:[],day:nowDay(now),count:0,nextRunAt:now},$inc:{revision:1}},{upsert:true});
    await this.markSheetDirty();return {userId,paused:body.paused};
  }
  async assertUserNotPaused(userId){
    const a=await this.accounts.findOne({userId},{projection:{adminPaused:1}});
    if(a?.adminPaused===true)throw new ConflictException('Automation is paused by an administrator.');
  }
  async adminAccounts(){
    const rows=await this.accounts.find({},{projection:{_id:0,userId:1,adminPaused:1,'settings.enabled':1,'settings.consent':1,lastRunAt:1,nextRunAt:1,'pipeline.status':1,tasks:1}}).sort({nextRunAt:1,userId:1}).limit(100).toArray();
    return Promise.all(rows.map(async a=>{const tasks=merge(a.tasks||[],await loadArchivedTasks(this.connection,a.userId));return {userId:a.userId,paused:a.adminPaused===true,enabled:a.settings?.enabled===true,consent:a.settings?.consent===true,lastRunAt:a.lastRunAt||null,nextRunAt:a.nextRunAt||null,status:a.pipeline?.status||'NOT_STARTED',verified:tasks.filter(t=>t.state==='VERIFIED_SUBMITTED').length,uncertain:tasks.filter(t=>t.state==='UNCERTAIN').length,pending:tasks.filter(t=>['READY_FOR_REVIEW','NEEDS_ATTENTION','HANDOFF_REQUIRED','QUEUED'].includes(t.state)).length};}));
  }
  async recordVerifiedEligibility(jobId,body,actor){
    if(typeof jobId!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(jobId))throw new BadRequestException('Use a current job UUID.');
    const job=await this.prisma.job.findUnique({where:{id:jobId},select:{id:true,status:true,deletedAt:true,expiresAt:true,sourceName:true,applyUrl:true,importSourceId:true,title:true,companyId:true,description:true,requirements:true,updatedAt:true,company:{select:{id:true,name:true,isActive:true}}}});
    if(!job||!await this.loadCurrentJob({jobId,title:job.title,company:job.company?.name,sourceName:job.sourceName,applicationUrl:job.applyUrl}))throw new ConflictException('Employer source or listing is no longer current.');
    let verified;try{verified=validateVerifiedEligibility(body,job,actor);}catch(e){throw new BadRequestException(e.message);}
    const updated=await this.prisma.job.updateMany({where:{id:jobId,updatedAt:job.updatedAt,status:'ACTIVE',deletedAt:null},data:{requirements:{...(job.requirements&&typeof job.requirements==='object'&&!Array.isArray(job.requirements)?job.requirements:{}),verifiedEligibility:verified.eligibility},...verified.salary}});
    if(updated.count!==1)throw new ConflictException('Listing changed; verify the current posting again.');
    await this.markSheetDirty();return {jobId,recorded:true,backgroundCompleteness:verified.eligibility.allEligibilityCriteriaStructured};
  }
  async accountReport(userId,{reconcile=false}={}){
    if(typeof userId!=='string'||!userId||userId.length>250)throw new BadRequestException('Invalid candidate identifier.');
    const candidate=await this.users.findOne({_id:userId,role:'USER'},{projection:{_id:1}});
    if(!candidate)throw new NotFoundException('Candidate not found.');
    const state=await this.accounts.findOne({userId},{projection:{tasks:1,runHistory:1,pipeline:1,lastRunAt:1,nextRunAt:1}});
    if(reconcile){await this.reconcileSubmissionRecords(userId,state);await this.markSheetDirty();}
    const [ledger,access,policy]=await Promise.all([this.connection.collection('application_automation_ledgers').findOne({_id:userId}),this.getEntitlement(userId),this.getControl()]);
    const rows=reportApplications(userId,merge(state?.tasks||[],await loadArchivedTasks(this.connection,userId)),ledger?.reservations||[]);
    const usage=await this.usage(userId,access,policy);
    return {userId,generatedAt:new Date(),entitlement:access,usage,lastRunAt:state?.lastRunAt||null,nextRunAt:state?.nextRunAt||null,applications:rows,runs:[...(state?.runHistory||[])].reverse().map(r=>({id:r.id,status:r.status,startedAt:r.startedAt,finishedAt:r.finishedAt,stages:r.stages,considered:r.considered,matched:r.matched,prepared:r.prepared,attention:r.attention,duplicatesSkipped:r.duplicatesSkipped,skippedIneligible:r.skippedIneligible,matchDecisions:r.matchDecisions||[],message:r.message}))};
  }
  async usage(userId,access,policy){
    return this.ledger.usage(userId,{timezone:policy.timezone,dailyLimit:policy.dailySubmitLimit,monthlyLimit:access.limits?.monthlyApplications||0,window:usageWindow(access)});
  }
  async getEntitlement(userId) { return entitlement(this.connection,userId); }
  async requireEntitlement(userId) {
    const access=await this.getEntitlement(userId);
    if(!access.allowed)throw new ForbiddenException({message:'A current verified paid subscription is required for automation.',code:access.reason});
    return access;
  }
  async loadCandidateProfile(userId,task){
    return this.users.findOne({_id:userId,isActive:true,role:'USER'},{projection:{...Object.fromEntries(core.PROFILE_FIELDS.map(k=>[k,1])),'dashboardData.applications':1,resumes:{$elemMatch:{isDefault:true,status:'ACTIVE',...(task?.resumeId?{id:task.resumeId}:{})}}}});
  }
  async loadCurrentJob(task,{allowTitleChange=false}={}){
    if(typeof task.jobId!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(task.jobId))return null;
    const job=await this.prisma.job.findUnique({where:{id:task.jobId},select:{id:true,status:true,deletedAt:true,expiresAt:true,sourceName:true,applyUrl:true,importSourceId:true,title:true,companyId:true,description:true,location:true,employmentType:true,remoteMode:true,requirements:true,experienceRequired:true,salaryMin:true,salaryMax:true,salaryCurrency:true,company:{select:{id:true,name:true,industry:true,isActive:true}}}});
    if(!job||job.status!=='ACTIVE'||job.deletedAt||!job.expiresAt||new Date(job.expiresAt)<=new Date()||(!allowTitleChange&&job.title!==task.title)||job.company?.isActive!==true||job.company.name!==task.company||job.sourceName!==task.sourceName||!manual.officialUrl(job.applyUrl)||manual.officialUrl(job.applyUrl)!==manual.officialUrl(task.applicationUrl)||!job.importSourceId)return null;
    const source=await this.prisma.jobImportSource.findUnique({where:{id:job.importSourceId},select:{isActive:true,lastSuccessAt:true,companyId:true,provider:true,boardUrl:true}});
    if(!source?.isActive||source.companyId!==job.companyId||source.provider!==job.sourceName||!belongsToBoard(job.sourceName,source.boardUrl,job.applyUrl)||!source.lastSuccessAt||Date.now()-new Date(source.lastSuccessAt).getTime()>36*60*60*1000)return null;
    return job;
  }
  async requireFreshEvidence(userId,account,index,job,profile,policy){
    const task=account.tasks[index];
    if(core.freshEvidence(task,job,profile,account.settings,policy.minimumMatchScore))return;
    await this.accounts.updateOne({userId,revision:account.revision,[`tasks.${index}.key`]:task.key,[`tasks.${index}.state`]:task.state},{$set:{[`tasks.${index}.state`]:'NEEDS_ATTENTION',[`tasks.${index}.reason`]:'Job description, confirmed profile, active resume or matching preferences changed (or older evidence is missing). Re-prepare against the current listing before review.',[`tasks.${index}.updatedAt`]:new Date()},$inc:{revision:1}});
    throw new ConflictException({message:'Prepared evidence is stale or unavailable. Refresh the queue and re-prepare this application.',code:'STALE_EVIDENCE'});
  }
  preparedWithEvidence(task,profile,fingerprint,now){
    const prepared=core.prepareTask(task,profile,now);
    if(!fingerprint||!task.jobFingerprint)return {...prepared,profileFingerprint:null,state:'NEEDS_ATTENTION',reason:'Current role description and confirmed active resume bytes are required before review.'};
    return {...prepared,profileFingerprint:fingerprint};
  }
  async reconcileSubmissionRecords(userId,state){
    try{await this.ledger.recover(userId);}catch{}
    // Recover confirmed ledger outcomes when a process dies between the
    // provider response and account display update. Never invent or resend.
    for(const [index,task] of (state?.tasks||[]).entries()){
      if(task.state!=='SUBMITTING')continue;
      const stale=Date.now()-new Date(task.attemptedAt||task.updatedAt||0).getTime()>15*60*1000;
      if(!task.reservationId&&!stale)continue;
      try{
        const row=task.reservationId?await this.ledger.getReservation(userId,task.reservationId):null;
        let next,receipt,reason;
        if(row?.state==='VERIFIED_SUBMITTED'&&row.receipt){next='VERIFIED_SUBMITTED';receipt=row.receipt;reason='Verified employer receipt recovered from durable ledger.';}
        else if(row?.state==='UNCERTAIN'){next='UNCERTAIN';reason='Submission outcome uncertain; do not resend.';}
        else if(row?.state==='CANCELLED'||row?.state==='FAILED_CONCLUSIVE'){next='HANDOFF_REQUIRED';reason='Ledger records no verified application. Review employer page; do not infer success.';}
        else if(stale){
          if(row?.state==='DISPATCHING'){
            const transitioned=await this.ledger.transition({userId,reservationId:task.reservationId,state:'UNCERTAIN',reason:'Dispatch interrupted; provider receipt unavailable'});
            if(!transitioned.ok)continue;
          }
          next='UNCERTAIN';reason='Interrupted application needs reconciliation. No confirmed receipt; repeat blocked.';
        }
        if(!next)continue;
        const updatedAt=new Date(),key=`tasks.${index}`;
        const result=await this.accounts.updateOne({userId,[key+'.key']:task.key,[key+'.state']:'SUBMITTING',...(task.reservationId?{[key+'.reservationId']:task.reservationId}:{})},{$set:{[key+'.state']:next,[key+'.reason']:reason,[key+'.updatedAt']:updatedAt,...(receipt?{[key+'.receipt']:receipt,[key+'.submittedAt']:row.dispatchedAt||updatedAt}:{})},$inc:{revision:1}});
        if(result.modifiedCount)state.tasks[index]={...task,state:next,reason,updatedAt,...(receipt?{receipt,submittedAt:row.dispatchedAt||updatedAt}:{})};
      }catch{/* A storage error is not evidence of delivery. Retain the non-retryable state. */}
    }
  }
  async lastDayPassResult(userId,state,policy){
    try{
      const pass=await this.connection.collection('subscriptions').findOne({userId,billingPeriod:'DAY'},{sort:{startDate:-1},projection:{id:1,startDate:1,expiresAt:1,status:1}});
      if(!pass||!(pass.startDate instanceof Date)||!(pass.expiresAt instanceof Date)||pass.expiresAt-pass.startDate!==86400000)return null;
      const payment=await this.connection.collection('payments').findOne({userId,subscriptionId:pass.id,billingPeriod:'DAY',testMode:false,status:{$in:['SUCCESS','REFUNDED']}},{projection:{status:1}});
      if(!payment)return null;
      const stats=await this.ledger.usage(userId,{timezone:policy.timezone,window:{start:pass.startDate,end:pass.expiresAt}});
      return {startsAt:pass.startDate,expiresAt:pass.expiresAt,status:payment.status==='REFUNDED'?'REFUNDED':pass.status==='CANCELLED'?'CANCELLED':pass.expiresAt<=new Date()?'EXPIRED':'ACTIVE',prepared:state?.passPrepared?.subscriptionId===pass.id?state.passPrepared.count:0,attempted:stats.monthlyAttempted,verified:stats.monthlyVerified,reserved:stats.monthlyReserved};
    }catch{return null;}
  }
  async get(userId) {
    const [state,access,policy]=await Promise.all([this.accounts.findOne(
      {userId},
      {projection:{_id:0,settings:1,tasks:1,day:1,count:1,passPrepared:1,nextRunAt:1,pipeline:1,lastRunAt:1,retryNotBefore:1,consecutiveFailures:1,runAttempts:1,recoveredRuns:1,leaseUntil:1,runHistory:1,adminPaused:1,backgroundAuthorization:1}},
    ),this.getEntitlement(userId),this.getControl()]);
    await this.reconcileSubmissionRecords(userId,state);
    const usage=await this.usage(userId,access,policy).catch(()=>null);
    const history=await loadArchivedTasks(this.connection,userId);
    const combined=state?{...state,tasks:merge(state.tasks||[],history)}:state;
    const lastDayPass=await this.lastDayPassResult(userId,state,policy);
    return {...publicState(combined),lastDayPass,...(access.billingPeriod==='DAY'?{todayPrepared:state?.passPrepared?.subscriptionId===access.subscriptionId?state.passPrepared.count:0}:{}),entitlement:access,workflow:{...policy,userPaused:state?.adminPaused===true,usage,runHistory:[...(state?.runHistory||[])].reverse()}};
  }
  async save(userId, body) {
    let settings;
    try {
      settings = core.validateSettings(body);
    } catch (e) {
      throw new BadRequestException(e.message);
    }
    if(settings.enabled){
      await this.assertUserNotPaused(userId);
      const access=await this.requireEntitlement(userId);
      settings.dailyLimit=Math.min(settings.dailyLimit,access.limits.dailyMatches);
    }
    const now = new Date();
    // A revision counter fences running workers; pause/update invalidates their write.
    await this.accounts.updateOne(
      { userId },
      {
        $set: { settings, nextRunAt: now, updatedAt: now, ...(!settings.enabled||!settings.consent?{backgroundAuthorization:{enabled:false,revokedAt:now}}:{}) },
        $setOnInsert: { userId, tasks: [], day: nowDay(now), count: 0 },
        $inc: { revision: 1 },
      },
      { upsert: true },
    );
    await this.markSheetDirty();return this.get(userId);
  }
  async setBackgroundAuthorization(userId,body){
    if(typeof body?.enabled!=='boolean')throw new BadRequestException('Explicit background submission authorization required.');
    if(body.enabled===false){await this.accounts.updateOne({userId},{$set:{backgroundAuthorization:{enabled:false,revokedAt:new Date()}},$inc:{revision:1}});await this.markSheetDirty();return this.get(userId);}
    if(body.confirmed!==true||body.noticeVersion!==BACKGROUND_NOTICE)throw new BadRequestException('Review and explicitly confirm the current background submission data scope.');
    await this.assertUserNotPaused(userId);await this.requireEntitlement(userId);
    const account=await this.accounts.findOne({userId});
    if(!account?.settings?.enabled||!account.settings.consent)throw new ConflictException('Enable preparation and consent first.');
    const first=typeof body.firstName==='string'?body.firstName.trim():'',last=typeof body.lastName==='string'?body.lastName.trim():'';
    if(!first||!last||first.length>100||last.length>100||/[<>@]|https?:/i.test(first+last))throw new BadRequestException('Confirm exact first and last names.');
    const profile=await this.loadCandidateProfile(userId),fingerprint=core.profileFingerprint(profile,account.settings);
    if(!fingerprint||!profile?.email||!profile?.phone||[first,last].join(' ').toLowerCase()!==String(profile.fullName||'').trim().replace(/\s+/g,' ').toLowerCase())throw new BadRequestException('Confirm profile name, email, phone and active resume before authorizing background submission.');
    const result=await this.accounts.updateOne({userId,revision:account.revision,'settings.enabled':true,'settings.consent':true,adminPaused:{$ne:true}},{$set:{backgroundAuthorization:{enabled:true,firstName:first,lastName:last,noticeVersion:BACKGROUND_NOTICE,profileFingerprint:fingerprint,authorizedAt:new Date()}},$inc:{revision:1}});
    if(!result.modifiedCount)throw new ConflictException('Profile or settings changed. Review authorization again.');
    await this.markSheetDirty();return this.get(userId);
  }
  backgroundAuthorized(account,profile,job,task,policy,deadline){
    const auth=account?.backgroundAuthorization;
    if(!backgroundEnabled()||!deadline||deadline<=new Date()||policy.paused||policy.dryRun||account?.adminPaused===true||!account?.settings?.enabled||!account.settings.consent||auth?.enabled!==true||auth.noticeVersion!==BACKGROUND_NOTICE||!auth.profileFingerprint||!job||!task||!greenhouse.target(task))return false;
    if(auth.profileFingerprint!==core.profileFingerprint(profile,account.settings))return false;
    if([auth.firstName,auth.lastName].join(' ').toLowerCase()!==String(profile?.fullName||'').trim().replace(/\s+/g,' ').toLowerCase())return false;
    const match=core.evaluateJob(job,account.settings,profile).match;
    return !!(match?.backgroundEligible&&Number.isFinite(match.score)&&match.score>=policy.minimumMatchScore&&core.freshEvidence(task,job,profile,account.settings,policy.minimumMatchScore));
  }
  async processBackground(userId,state,deadline){
    if(!backgroundEnabled()||state?.runDisposition||state?.pipeline?.status!=='SUCCESS'||!state.backgroundAuthorization?.enabled)return state;
    const cfg=await this.getControl();if(cfg.paused||cfg.dryRun)return state;
    let attempted=0;
    // The caller holds the shared worker lease. A failed or review-only listing
    // never prevents the next queued candidate from being processed.
    for(const task of (state.tasks||[])){
      if(deadline<=new Date()||attempted>=cfg.dailySubmitLimit)break;
      if(task.state!=='READY_FOR_REVIEW'||task.backgroundEligible!==true||!greenhouse.target(task))continue;
      const [account,profile,job,policy]=await Promise.all([this.accounts.findOne({userId}),this.loadCandidateProfile(userId,task),this.loadCurrentJob(task),this.getControl()]);
      if(!this.backgroundAuthorized(account,profile,job,task,policy,deadline))continue;
      attempted++;
      try{await this.submitTask(userId,task.key,{firstName:account.backgroundAuthorization.firstName,lastName:account.backgroundAuthorization.lastName,consent:true},{background:true,deadline});}
      catch{this.logger.warn('A background application required review or could not be safely processed; no speculative retry.');}
    }
    return attempted?this.get(userId):state;
  }
  async run(userId, scheduled = false) {
    // Coalesce duplicate requests for an already running account and avoid an unbounded manual queue.
    if (this.activeRuns.has(userId)) return this.activeRuns.get(userId);
    if (this.activeRuns.size >= core.AGENT_CONCURRENCY)
      return {...await this.get(userId),runDisposition:'PROCESS_BUSY'};
    const work = this.runWithGlobalLease(userId, scheduled);
    this.activeRuns.set(userId, work);
    try { return await work; } finally { if(this.activeRuns.get(userId)===work)this.activeRuns.delete(userId);await this.markSheetDirty(); }
  }
  async runWithGlobalLease(userId,scheduled) {
    const lease=await this.workerLease.acquire(userId,core.LEASE_MS);
    if(!lease)return {...await this.get(userId),runDisposition:'PROCESS_BUSY'};
    try{await this.taskArchive.move(userId);const state=await this.runWithLease(userId,scheduled,lease.expiresAt);return await this.processBackground(userId,state,lease.expiresAt);}
    finally{try{await this.workerLease.release(lease);}catch{this.logger.warn('Worker release unavailable; durable lease will expire.');}}
  }
  async runWithLease(userId, scheduled, workerDeadline) {
    const access=await this.getEntitlement(userId);
    if(!access.allowed){
      if(!scheduled)await this.requireEntitlement(userId);
      // Delay unpaid accounts so old entries cannot starve paid candidates.
      await this.accounts.updateOne({userId,'settings.enabled':true,nextRunAt:{$lte:new Date()}},{$set:{nextRunAt:new Date(Date.now()+3600000)}});
      return {...await this.get(userId),runDisposition:'ENTITLEMENT_REQUIRED'};
    }
    const policy=await this.getControl();
    if(policy.paused)return {...await this.get(userId),runDisposition:'GLOBAL_PAUSE'};
    const currentAccount=await this.accounts.findOne({userId},{projection:{adminPaused:1}});
    if(currentAccount?.adminPaused===true)return {...await this.get(userId),runDisposition:'USER_PAUSE'};
    const usage=await this.usage(userId,access,policy);
    if(usage.monthlyAttempted+usage.monthlyReserved>=access.limits.monthlyApplications||usage.dailyAttempted+usage.dailyReserved>=policy.dailySubmitLimit){
      await this.accounts.updateOne({userId,'settings.enabled':true},{$set:{nextRunAt:new Date(Date.now()+3600000)}});
      return {...await this.get(userId),runDisposition:'QUOTA_REACHED'};
    }
    const now = new Date();
    const lease = randomUUID();
    if(!workerDeadline||workerDeadline<=now)return {...await this.get(userId),runDisposition:'PROCESS_BUSY'};
    const pipeline={id:lease,status:'RUNNING',startedAt:now,finishedAt:null,stages:[{name:'LEASE_ACQUIRED',at:now}],considered:0,matched:0,prepared:0,attention:0,skippedIneligible:0,duplicatesSkipped:0,minimumMatchScore:policy.minimumMatchScore,message:'Preparing against current sources; no external submission.'};
    const stage=(name)=>pipeline.stages.push({name,at:new Date()});
    const account = await this.accounts.findOneAndUpdate(
      {
        userId,
        'settings.enabled': true,
        'settings.consent': true,
        adminPaused:{$ne:true},
        ...(scheduled ? {nextRunAt:{$lte:now}} : {}),
        $and: [
          {$or:[{leaseUntil:{$lte:now}},{leaseUntil:{$exists:false}}]},
          {$or:[{retryNotBefore:{$lte:now}},{retryNotBefore:{$exists:false}}]},
          {$or:[{lastRunAt:{$lte:new Date(now.getTime()-core.MANUAL_COOLDOWN_MS)}},{lastRunAt:{$exists:false}}]},
        ],
      },
      { $set: { lease, leaseUntil: new Date(Math.min(workerDeadline.getTime(),now.getTime()+core.LEASE_MS)),pipeline,lastRunAt:now,nextRunAt:now },$inc:{runAttempts:1} },
      { returnDocument: 'before' },
    );
    if (!account) return {...await this.get(userId),runDisposition:'NOT_DUE_OR_COOLDOWN'};
    // The previous document identifies an abandoned lease without inventing a completed run.
    const recovered=!!account.lease;
    const guard=()=>({userId,lease,revision:account.revision,'settings.enabled':true,'settings.consent':true,adminPaused:{$ne:true},leaseUntil:{$gt:new Date()}});
    const terminalRun=(status,message)=>({...pipeline,stages:pipeline.stages.filter(s=>s.name!=='QUEUE_PERSISTED'),status,finishedAt:new Date(),message});
    const supersede=()=>{const ended=terminalRun('SUPERSEDED','Settings or application history changed; no stale queue write was made.');return this.accounts.updateOne({userId,lease,leaseUntil:{$gt:new Date()},'pipeline.status':'RUNNING'},{$set:{pipeline:ended},$push:historyPush(ended)});};
    const startingAccess=access;
    const paidCheckpoint=async()=>{
      const access=await this.getEntitlement(userId);
      const cfg=await this.getControl();
      const current=access.allowed&&!cfg.paused?await this.usage(userId,access,cfg):null;
      if(sameAccess(access,startingAccess)&&!cfg.paused&&current&&current.monthlyAttempted+current.monthlyReserved<access.limits.monthlyApplications&&current.dailyAttempted+current.dailyReserved<cfg.dailySubmitLimit&&cfg.minimumMatchScore===policy.minimumMatchScore)return true;
      const ended=terminalRun('PAUSED','Automation paused by entitlement, global pause or quota guard; no queue write or submission performed.');
      await this.accounts.updateOne(guard(),{$set:{pipeline:ended,nextRunAt:new Date(Date.now()+3600000)},$push:historyPush(ended)});
      return false;
    };
    const checkpoint=async()=>{
      if(!await paidCheckpoint())return false;
      const r=await this.accounts.updateOne(guard(),{$set:{pipeline:{...pipeline,stages:[...pipeline.stages]}}});
      if(!r.matchedCount) await supersede();
      return !!r.matchedCount;
    };
    try {
      if(recovered) {
        await this.accounts.updateOne({userId,lease},{$inc:{recoveredRuns:1},...(account.pipeline?.status==='RUNNING'?{$push:historyPush({...account.pipeline,status:'SUPERSEDED',finishedAt:new Date(),message:'Abandoned preparation lease recovered; no submission inferred.'})}:{})});
        stage('EXPIRED_LEASE_RECOVERED');
      }
      const profile=await this.loadCandidateProfile(userId);
      if (!profile) {
        const ended=terminalRun('PAUSED','Active candidate profile unavailable.');
        await this.accounts.updateOne(
          guard(),
          { $set: { 'settings.enabled': false, pipeline:ended },$push:historyPush(ended) },
        );
        return this.get(userId);
      }
      // The private archive is used only with current consent and digest validation. On any mismatch, use canonical Mongo (never stale Drive data).
      const archived = await this.archive
        .loadCurrentProfile(userId)
        .catch(() => null);
      // Private archive is verified against current Mongo; canonical fields and exact
      // active resume bytes remain the evidence used to prevent stale submissions.
      const settings={...account.settings,dailyLimit:Math.min(account.settings.dailyLimit,access.limits.dailyMatches)};
      const resumeEvidence=await readResumeEvidence(profile.resumes?.[0]);
      const preparationProfile={...profile,resumeEvidence,profileSource:archived?'PRIVATE_DRIVE_CURRENT':'CANONICAL_MONGO'};
      const fingerprint=core.profileFingerprint(profile,account.settings);
      stage('PROFILE_AND_CONSENT_VALIDATED');
      if(!await checkpoint())return this.get(userId);
      const tasks = account.tasks || [];
      const archivedHistory=await loadArchivedTasks(this.connection,userId);
      const visibleHistory=merge(tasks,archivedHistory);
      const day = nowDay(now);
      const pass=access.billingPeriod==='DAY',calendarCount=account.day===day?(account.count||0):0;
      let count = pass?(account.passPrepared?.subscriptionId===access.subscriptionId?account.passPrepared.count||0:0):calendarCount;
      // Existing external applications and prior queue entries suppress repeated roles.
      const historical = profile.dashboardData?.applications || [];
      const seen = new Set(visibleHistory.map((t) => t.key));
      const priorJobs = new Set(visibleHistory.map((t) => t.jobId));
      const historicalUrls = new Set(
        historical.map((a) => core.safeUrl(a.jobUrl)).filter(Boolean),
      );
      const historicalRoles = new Set(
        historical.map(
          (a) =>
            `${String(a.company || '')
              .toLowerCase()
              .trim()}|${String(a.jobTitle || '')
              .toLowerCase()
              .trim()}`,
        ),
      );
      for (let i = 0; i < tasks.length; i++)
        if (tasks[i].state === 'QUEUED' && new Date(tasks[i].retryAt) <= now) {
          try {
            const job=await this.loadCurrentJob(tasks[i],{allowTitleChange:true});
            const match=job&&core.evaluateJob(job,settings,profile,new Date()).match;
            if(!match||!Number.isFinite(match.score)||match.score<policy.minimumMatchScore){
              tasks[i]={...tasks[i],state:'NEEDS_ATTENTION',reason:'Current listing unavailable or no longer matches your confirmed preferences. Review employer manually.',updatedAt:new Date(),jobFingerprint:null,profileFingerprint:null};pipeline.attention++;continue;
            }
            tasks[i]=this.preparedWithEvidence({...tasks[i],...match,key:tasks[i].key,grounding:retrieval.retrieve(job,settings,match)},preparationProfile,fingerprint,new Date());
            pipeline.prepared++; if(tasks[i].state==='NEEDS_ATTENTION') pipeline.attention++;
          } catch {
            tasks[i] = core.retryTask(tasks[i], now);
          }
        }
      const capacity = Math.min(
        settings.dailyLimit - count,
        200 - tasks.length,
      );
      if (capacity > 0) {
        const activeSources=await this.prisma.jobImportSource.findMany({where:{isActive:true,company:{isActive:true},lastSuccessAt:{gt:new Date(now.getTime()-36*60*60*1000)}},select:{id:true}});
        stage('FRESH_SOURCES_SELECTED');
        const jobs = await this.prisma.job.findMany({
          where: {
            status: 'ACTIVE',
            deletedAt: null,
            importSourceId:{in:activeSources.map(s=>s.id)},
            sourceName:{in:['GREENHOUSE','LEVER']},
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            employmentType: { in: settings.employmentTypes },
            remoteMode: { in: settings.remoteModes },
            AND: [
              {
                OR: settings.roles.map((role) => ({
                  title: { contains: role, mode: 'insensitive' },
                })),
              },
            ],
          },
          select: {
            id: true,
            title: true,
            location: true,
            status: true,
            expiresAt: true,
            deletedAt: true,
            applyUrl: true,
            sourceName: true,
            importSourceId:true,
            description: true,
            requirements:true,experienceRequired:true,salaryMin:true,salaryMax:true,salaryCurrency:true,
            skills: true,
            employmentType: true,
            remoteMode: true,
            company: { select: { id:true,name: true,industry:true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        });
        pipeline.considered=jobs.length;stage('JOBS_RETRIEVED');
        const matches = jobs
          .map((j) => {
            const decision=core.evaluateJob(j,settings,profile,now),match=decision.match;
            const accepted=!!match&&Number.isFinite(match.score)&&match.score>=policy.minimumMatchScore;
            (pipeline.matchDecisions||=[]).push({jobId:j.id,state:accepted?'MATCHED':decision.reason==='EXPIRED_OR_INACTIVE'?'EXPIRED':'SKIPPED_INELIGIBLE',reason:accepted?decision.reason:match&&Number.isFinite(match.score)?'BELOW_MATCH_THRESHOLD':decision.reason,score:match?.score??null});
            return accepted?{...match,grounding:retrieval.retrieve(j,settings,match)}:null;
          })
          .filter(Boolean)
          .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.grounding.rankScore-a.grounding.rankScore);
        pipeline.eligibleMatches=matches.length;pipeline.skippedIneligible=jobs.length-matches.length;stage('EVIDENCE_RANKED');
        if(!await checkpoint())return this.get(userId);
        for (const m of matches) {
          if (tasks.length >= 200 || count >= settings.dailyLimit) break;
          if (
            seen.has(m.key) ||
            priorJobs.has(m.jobId) ||
            tasks.some(t => t.state === 'USER_REPORTED' && manual.sameApplication(t,m)) ||
            visibleHistory.some(t=>['USER_REPORTED','VERIFIED_SUBMITTED','SUBMITTING','UNCERTAIN'].includes(t.state)&&String(t.company||'').trim().toLowerCase()===m.company.toLowerCase()) ||
            historical.some(a=>String(a.company||'').trim().toLowerCase()===m.company.toLowerCase()) ||
            historicalUrls.has(m.applicationUrl) ||
            historicalRoles.has(
              `${m.company.toLowerCase()}|${m.title.toLowerCase()}`,
            )
          ) {
            pipeline.duplicatesSkipped++;const decision=pipeline.matchDecisions?.find(d=>d.jobId===m.jobId);if(decision)Object.assign(decision,{state:'SKIPPED_DUPLICATE',reason:'EXISTING_COMPANY_OR_JOB_HISTORY'});continue;
          }
          seen.add(m.key);
          priorJobs.add(m.jobId);
          pipeline.matched++;
          const task = core.makeTask(m, now);
          const prepared=this.preparedWithEvidence(task,preparationProfile,fingerprint,new Date());tasks.push(prepared);
          pipeline.prepared++;if(prepared.state==='NEEDS_ATTENTION')pipeline.attention++;
          count++;
        }
      }
      stage('DRAFTS_VALIDATED');
      if(!await paidCheckpoint())return this.get(userId);
      stage('QUEUE_PERSISTED');pipeline.status='SUCCESS';pipeline.finishedAt=new Date();pipeline.message='Matching and queue preparation complete. Candidate review is required; no application was submitted.';
      const persisted=await this.accounts.updateOne(
        guard(),
        {
          $set: {
            tasks,
            day,
            count:pass?calendarCount+pipeline.prepared:count,
            ...(pass?{passPrepared:{subscriptionId:access.subscriptionId,count}}:{}),
            nextRunAt: new Date(now.getTime() + (policy.runIntervalMinutes||60)*60000),
            updatedAt: now, pipeline,consecutiveFailures:0,
          },
          $unset:{retryNotBefore:''},
          $push:historyPush(pipeline),
          $inc: { revision: 1 },
        },
      );
      if(!persisted.matchedCount) await supersede();
    } catch (err) {
      const failures=Math.min(30,(account.consecutiveFailures||0)+1);
      const retryNotBefore=new Date(Date.now()+core.failureBackoffMs(failures));
      const failure={...pipeline,stages:pipeline.stages.filter(s=>s.name!=='QUEUE_PERSISTED'),status:'RETRY_SCHEDULED',finishedAt:new Date(),message:'Preparation failed; capped retry scheduled without sending any application.'};
      const retry=await this.accounts.updateOne(guard(),{
        $set:{consecutiveFailures:failures,retryNotBefore,nextRunAt:retryNotBefore,pipeline:failure},$push:historyPush(failure)
      });
      if(retry.matchedCount)
        this.logger.warn('Agent preparation failed. Retry scheduled; no external application submitted.');
      else {
        this.logger.warn('Agent preparation returned an error, but this lease did not schedule a retry. Read committed pipeline state.');
        await supersede();
      }
    } finally {
      await this.accounts.updateOne(
        { userId, lease },
        { $unset: { lease: '', leaseUntil: '' } },
      );
    }
    return this.get(userId);
  }
  async recordManual(userId, body) {
    if (body?.confirmed !== true) throw new BadRequestException('Confirm that you submitted this application yourself.');
    const profile = await this.users.findOne({ _id: userId, isActive: true, role: 'USER' }, { projection: { 'dashboardData.applications': 1 } });
    if (!profile) throw new ForbiddenException('Active candidate account required.');
    let job = null;
    if (body.jobId !== undefined && body.jobId !== null && body.jobId !== '') {
      if (typeof body.jobId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.jobId)) throw new BadRequestException('Invalid job identifier.');
      job = await this.prisma.job.findUnique({where:{id:body.jobId},select:{id:true,title:true,company:{select:{name:true}},location:true,applyUrl:true,sourceName:true,deletedAt:true}});
      if(!job)throw new NotFoundException('Employer listing no longer exists.');
    }
    const now=new Date();let input;
    try { input=manual.validateManual(body,job,now); } catch(e){throw new BadRequestException(e.message);}
    const historical=profile.dashboardData?.applications||[];
    if(historical.some(a=>manual.sameApplication({company:a.company,title:a.jobTitle,applicationUrl:a.jobUrl,jobId:a.jobReference},input)))throw new ConflictException('An existing historical application matches this role. Review your application history.');
    // Revision fencing prevents races with the agent and duplicate manual writes.
    try{await this.accounts.updateOne({userId},{$setOnInsert:{userId,settings:defaults,tasks:[],day:nowDay(now),count:0,revision:0}},{upsert:true});}catch(e){if(e.code!==11000)throw e;}
    for(let retry=0;retry<5;retry++){
      const account=await this.accounts.findOne({userId}),tasks=account?.tasks||[];
      if((await loadArchivedTasks(this.connection,userId)).some(t=>manual.sameApplication(t,input)))throw new ConflictException('A verified or uncertain archived application matches this role. It cannot be overwritten.');
      const indexes=tasks.map((t,i)=>manual.sameApplication(t,input)?i:-1).filter(i=>i>=0);
      if(indexes.some(i=>manual.protectedStates.has(tasks[i].state)))throw new ConflictException('This application has a verified or uncertain API submission. It cannot be overwritten.');
      if(indexes.length>1)throw new ConflictException('Multiple existing applications match. Review your existing history.');
      const index=indexes[0]??-1;
      if(index>=0&&tasks[index].state==='USER_REPORTED')return this.get(userId);
      if(index<0&&tasks.length>=200)throw new ConflictException('Your application history has reached its 200-record safety limit.');
      const record=manual.makeManual(input,index>=0?tasks[index]:null,now);
      const update=index>=0?{$set:{[`tasks.${index}`]:record,updatedAt:now},$inc:{revision:1}}:{$push:{tasks:record},$set:{updatedAt:now},$inc:{revision:1}};
      const result=await this.accounts.updateOne({userId,revision:account.revision,...(index>=0?{[`tasks.${index}.key`]:tasks[index].key}:{})},update);
      if(result.matchedCount){await this.markSheetDirty();return this.get(userId);}
    }
    throw new ConflictException('Your application history changed. Refresh and retry.');
  }
  async updateManual(userId,key,body){
    if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))throw new BadRequestException('Invalid application identifier.');
    for(let retry=0;retry<5;retry++){
      const account=await this.accounts.findOne({userId}),index=account?.tasks.findIndex(t=>t.key===key)??-1;
      if(index<0)throw new NotFoundException('Application not found.');
      let updated;try{updated=manual.updateManual(account.tasks[index],body);}catch(e){throw new BadRequestException(e.message);}
      if(updated===account.tasks[index])return this.get(userId);
      const result=await this.accounts.updateOne({userId,revision:account.revision,[`tasks.${index}.key`]:key,[`tasks.${index}.state`]:'USER_REPORTED'},{$set:{[`tasks.${index}`]:updated,updatedAt:updated.updatedAt},$inc:{revision:1}});
      if(result.matchedCount){await this.markSheetDirty();return this.get(userId);}
    }
    throw new ConflictException('Your application history changed. Refresh and retry.');
  }
  async updateTask(userId, key, body) {
    if(!['cancel','report'].includes(body?.action)){await this.assertUserNotPaused(userId);await this.requireEntitlement(userId);if((await this.getControl()).paused)throw new ConflictException('Automation globally paused.');}
    const account = await this.accounts.findOne({ userId });
    if (!account) throw new NotFoundException('Agent account not found');
    const index = account.tasks.findIndex((t) => t.key === key);
    if (index < 0) throw new NotFoundException('Application not found');
    if (
      ['approve', 'retry','refresh'].includes(body.action) &&
      (!account.settings.enabled || !account.settings.consent)
    )
      throw new ConflictException(
        'Enable the agent before approving or retrying applications.',
      );
    let updated;
    try {
      updated = core.transition(account.tasks[index], body.action, body);
    } catch (e) {
      throw new BadRequestException(e.message);
    }
    const res = await this.accounts.updateOne(
      { userId, revision: account.revision, [`tasks.${index}.key`]: key },
      {
        $set: {
          [`tasks.${index}`]: updated,
          ...(['retry','refresh'].includes(body.action) ? { nextRunAt: new Date() } : {}),
        },
        $inc: { revision: 1 },
      },
    );
    if (!res.matchedCount)
      throw new ConflictException('Your queue changed; refresh and try again.');
    await this.markSheetDirty();return this.get(userId);
  }
  async formAssist(userId,key,body) {
    await this.assertUserNotPaused(userId);
    await this.requireEntitlement(userId);
    if((await this.getControl()).paused)throw new ConflictException('Automation globally paused.');
    if(body?.consent!==true)throw new BadRequestException('Confirm per-application form-assist consent.');
    const account=await this.accounts.findOne({userId});
    const index=account?.tasks.findIndex(t=>t.key===key)??-1;
    if(index<0)throw new NotFoundException('Application not found.');
    const task=account.tasks[index];
    if(!account.settings?.enabled||!account.settings?.consent||!['READY_FOR_REVIEW','HANDOFF_REQUIRED'].includes(task.state))throw new ConflictException('Review a current eligible application with agent consent first.');
    const [job,profile,policy]=await Promise.all([this.loadCurrentJob(task),this.loadCandidateProfile(userId,task),this.getControl()]);
    await this.requireFreshEvidence(userId,account,index,job,profile,policy);
    const resume=profile?.resumes?.[0];
    let payload;try{payload=assist.candidatePayload(task,profile,resume,body);}catch(err){throw new BadRequestException(err.message);}
    // Public GET only for current Greenhouse schema. No applicant details or auth key are sent.
    const schema=await assist.discover(task);
    if(schema.status==='POSTING_CHANGED')throw new ConflictException('Employer posting changed; review the original job before proceeding.');
    await this.requireEntitlement(userId);
    const [latestJob,latestProfile,latestPolicy]=await Promise.all([this.loadCurrentJob(task),this.loadCandidateProfile(userId,task),this.getControl()]);
    if(latestPolicy.paused)throw new ConflictException('Automation globally paused.');
    await this.requireFreshEvidence(userId,account,index,latestJob,latestProfile,latestPolicy);
    const updated=await this.accounts.updateOne({userId,revision:account.revision,[`tasks.${index}.key`]:key,[`tasks.${index}.state`]:task.state,'settings.enabled':true,'settings.consent':true,adminPaused:{$ne:true}},
      {$set:{[`tasks.${index}.state`]:'HANDOFF_REQUIRED',[`tasks.${index}.formAssistAt`]:new Date(),[`tasks.${index}.formAssistSchema`]:schema.status,[`tasks.${index}.reason`]:'Form-assist packet prepared for your explicit review. No employer application was sent.',[`tasks.${index}.updatedAt`]:new Date()},$inc:{revision:1}});
    if(!updated.matchedCount)throw new ConflictException('Application changed. Refresh and try again.');
    await this.markSheetDirty();return {payload,schema,state:'HANDOFF_REQUIRED'};
  }
  async submitTask(userId, key, body, internal={}) {
    await this.assertUserNotPaused(userId);
    const access=await this.requireEntitlement(userId);
    const policy=await this.getControl();
    if(policy.paused)throw new ConflictException('Automation globally paused.');
    const account = await this.accounts.findOne({ userId });
    const index = account?.tasks.findIndex((t) => t.key === key) ?? -1;
    if (index < 0) throw new NotFoundException('Application not found');
    const task = account.tasks[index];
    if (
      !account.settings.enabled ||
      !account.settings.consent ||
      task.state !== 'READY_FOR_REVIEW' ||
      body?.consent !== true
    )
      throw new ConflictException(
        'Review the application and explicitly consent before submitting.',
      );
    if (!greenhouse.target(task))
      throw new BadRequestException(
        'No authorized API integration for this employer; use handoff.',
      );
    const job=await this.loadCurrentJob(task);
    const first = String(body.firstName || '').trim(),
      last = String(body.lastName || '').trim();
    if (
      !first ||
      !last ||
      first.length > 100 ||
      last.length > 100 ||
      /[<>@]|https?:/i.test(first + last)
    )
      throw new BadRequestException(
        'Enter your real first and last name as used on your profile.',
      );
    const profile=await this.loadCandidateProfile(userId,task);
    await this.requireFreshEvidence(userId,account,index,job,profile,policy);
    if(internal.background&&!this.backgroundAuthorized(account,profile,job,task,policy,internal.deadline))throw new ConflictException('Background submission authorization or verified eligibility is no longer current.');
    const resume = profile?.resumes?.[0];
    if (
      !profile ||
      !resume ||
      [first, last].join(' ').toLowerCase() !==
        String(profile.fullName).trim().replace(/\s+/g, ' ').toLowerCase()
    )
      throw new BadRequestException(
        'Confirm your profile name and current resume before submitting.',
      );
    if (
      !profile.email ||
      !profile.phone ||
      !resume.fileData ||
      !resume.fileName
    )
      throw new BadRequestException(
        'Profile email, phone, and resume are required.',
      );
    const currentPolicy=await this.getControl();
    if(currentPolicy.paused)throw new ConflictException('Automation globally paused.');
    if(currentPolicy.dryRun)return {...await this.get(userId),runDisposition:'DRY_RUN'};
    if(!internal.background&&body.liveConfirmed!==true)throw new BadRequestException('Explicit confirmation of this live employer submission required.');
    const currentAccess=await this.requireEntitlement(userId);
    const identity=await this.companyIdentity.resolve(job.company.id,job.company.name);
    const manualTasks=this.companyIdentity.canonicalizeManualTasks([...historicTasks(profile),...account.tasks.filter(t=>t.key!==key)],identity);
    const reservation=await this.ledger.reserve({userId,companyId:identity.companyId,companyName:identity.companyName,jobId:task.jobId||task.key,applicationUrl:task.applicationUrl,timezone:currentPolicy.timezone,dailyLimit:currentPolicy.dailySubmitLimit,monthlyLimit:currentAccess.limits.monthlyApplications,window:usageWindow(currentAccess),manualTasks});
    if(!reservation.ok)throw new ConflictException({message:'Application quota or duplicate guard prevented submission.',code:reservation.reason});
    const reservationId=reservation.reservationId;
    // Fence the irreversible request BEFORE network execution. A crash or ambiguous response stays in a non-retryable state.
    const claim = await this.accounts.updateOne(
      {
        userId,
        revision: account.revision,
        'settings.enabled': true,
        'settings.consent': true,
        adminPaused:{$ne:true},
        [`tasks.${index}.state`]: 'READY_FOR_REVIEW',
      },
      {
        $set: {
          [`tasks.${index}.state`]: 'SUBMITTING',
          [`tasks.${index}.reason`]:
            'Submission in progress; never resend this application.',
          [`tasks.${index}.updatedAt`]: new Date(),
          [`tasks.${index}.attemptedAt`]: new Date(),
          [`tasks.${index}.reservationId`]:reservationId,
        },
        $inc: { revision: 1 },
      },
    );
    if (!claim.modifiedCount){
      await this.ledger.transition({userId,reservationId,state:'CANCELLED',reason:'Queue claim changed before dispatch'});
      throw new ConflictException('Application changed. Refresh and review it again.');
    }
    const resumeBytes = require('../drive-archive/archive-core.js').bufferOf(
      resume.fileData,
    );
    let dispatched=false;
    const result = await greenhouse.submit(task, {
      firstName: first,
      lastName: last,
      email: profile.email,
      phone: profile.phone,
      resumeBytes,
      mimeType: resume.mimeType,
      fileName: resume.fileName,
    },{beforeDispatch:async()=>{
      const [ent,cfg,latest]=await Promise.all([this.getEntitlement(userId),this.getControl(),this.accounts.findOne({userId})]);
      if(!sameAccess(ent,currentAccess)||cfg.timezone!==currentPolicy.timezone||cfg.dailySubmitLimit!==currentPolicy.dailySubmitLimit||cfg.paused||cfg.dryRun||latest?.adminPaused===true||!latest?.settings.enabled||!latest?.settings.consent||!latest.tasks.some(t=>t.key===key&&t.state==='SUBMITTING'&&t.reservationId===reservationId))return false;
      const [liveJob,liveProfile]=await Promise.all([this.loadCurrentJob(task),this.loadCandidateProfile(userId,task)]);
      if(!core.freshEvidence(task,liveJob,liveProfile,latest.settings,cfg.minimumMatchScore))return false;
      if(internal.background&&!this.backgroundAuthorized(latest,liveProfile,liveJob,task,cfg,internal.deadline))return false;
      const begun=await this.ledger.transition({userId,reservationId,state:'DISPATCHING'});
      dispatched=begun.ok;
      if(!dispatched)return false;
      // A confirmed pause/revocation after the ledger transition but before POST
      // is a conclusive no-send. The attempted reservation stays counted.
      const [finalCfg,finalAccount,finalEnt]=await Promise.all([this.getControl(),this.accounts.findOne({userId}),this.getEntitlement(userId)]);
      return !!((!internal.background||this.backgroundAuthorized(finalAccount,liveProfile,liveJob,task,finalCfg,internal.deadline))&&!finalCfg.paused&&!finalCfg.dryRun&&finalCfg.minimumMatchScore===cfg.minimumMatchScore&&sameAccess(finalEnt,ent)&&finalAccount?.revision===latest.revision&&finalAccount.adminPaused!==true&&finalAccount.settings?.enabled&&finalAccount.settings?.consent);
    }});
    const terminal=dispatched?(result.state==='VERIFIED_SUBMITTED'?'VERIFIED_SUBMITTED':result.state==='UNCERTAIN'?'UNCERTAIN':'FAILED_CONCLUSIVE'):'CANCELLED';
    const settled=await this.ledger.transition({userId,reservationId,state:terminal,receipt:result.receipt,reason:result.reason});
    if(!settled.ok)throw new ConflictException('Application outcome needs reconciliation. Do not resend.');
    await this.accounts.updateOne(
      {
        userId,
        [`tasks.${index}.key`]: key,
        [`tasks.${index}.state`]: 'SUBMITTING',
      },
      {
        $set: {
          [`tasks.${index}.state`]: result.state,
          [`tasks.${index}.reason`]: result.reason,
          [`tasks.${index}.updatedAt`]: new Date(),
          ...(result.receipt
            ? { [`tasks.${index}.receipt`]: result.receipt }
            : {}),
          ...(result.state === 'VERIFIED_SUBMITTED'
            ? { [`tasks.${index}.submittedAt`]: new Date() }
            : {}),
        },
        $inc: { revision: 1 },
      },
    );
    await this.markSheetDirty();return this.get(userId);
  }
  async scheduledTick(){if(embeddedScheduleEnabled())return this.tick();}
  async tick({shouldContinue=()=>true}={}) {
    if(this.tickRunning)return {status:'BUSY',due:0,processed:0,deferred:0,failed:0};
    this.tickRunning=true;
    try {
      if((await this.getControl()).paused)return {status:'PAUSED',due:0,processed:0,deferred:0,failed:0};
      const now=new Date();
      const docs=await this.accounts.find({
        'settings.enabled':true,'settings.consent':true,adminPaused:{$ne:true},nextRunAt:{$lte:now},
        $and:[
          {$or:[{leaseUntil:{$lte:now}},{leaseUntil:{$exists:false}}]},
          {$or:[{retryNotBefore:{$lte:now}},{retryNotBefore:{$exists:false}}]},
          {$or:[{lastRunAt:{$lte:new Date(now.getTime()-core.MANUAL_COOLDOWN_MS)}},{lastRunAt:{$exists:false}}]},
        ],
      },{projection:{userId:1}}).sort({nextRunAt:1,userId:1}).limit(10).toArray();
      // Fair, oldest due first. Each batch is bounded; next minute picks up remaining due accounts.
      let processed=0,deferred=0,failed=0;
      for(const doc of docs){
        if(!shouldContinue()){deferred+=docs.length-processed-deferred-failed;break;}
        try{const r=await this.run(doc.userId,true);if(r?.runDisposition)deferred++;else if(r?.pipeline?.status==='RETRY_SCHEDULED')failed++;else processed++;}
        catch{failed++;this.logger.warn('Candidate automation run failed; subsequent eligible users remain runnable.');}
      }
      return {status:failed?'PARTIAL':'SUCCESS',due:docs.length,processed,deferred,failed};
    } finally { this.tickRunning=false; }
  }
  async adminOverview() {
    const results = await this.accounts
      .aggregate([
        { $unwind: '$tasks' },
        { $project:{userId:1,task:'$tasks',active:{$literal:1}} },
        { $unionWith:{coll:'application_agent_terminal_history',pipeline:[{$project:{userId:1,task:1,active:{$literal:0}}}]} },
        { $sort:{active:-1} },
        { $group:{_id:{userId:'$userId',key:'$task.key'},state:{$first:'$task.state'}} },
        { $group: { _id: '$state', count: { $sum: 1 } } },
      ])
      .toArray();
    const enabled = await this.accounts.countDocuments({
      'settings.enabled': true,
    });
    const [pipelines,due,retryScheduled,globalWorker,headlessWorker]=await Promise.all([
      this.accounts.aggregate([{$match:{'settings.enabled':true}},{$group:{_id:'$pipeline.status',count:{$sum:1}}}]).toArray(),
      this.accounts.countDocuments({'settings.enabled':true,'settings.consent':true,nextRunAt:{$lte:new Date()}}),
      this.accounts.countDocuments({'settings.enabled':true,'settings.consent':true,retryNotBefore:{$gt:new Date()}}),
      this.workerLease.status(),
      new HeadlessWorker(this.connection,{}).status(),
    ]);
    return {
      enabled,
      workflow:await this.getControl(),
      states: Object.fromEntries(results.map((x) => [x._id, x.count])),
      scheduler:{pipelineStates:Object.fromEntries(pipelines.map(x=>[x._id||'NOT_STARTED',x.count])),due,retryScheduled,processActive:this.activeRuns.size,processConcurrencyLimit:core.AGENT_CONCURRENCY,globalWorker,headlessWorker,schedulerMode:embeddedScheduleEnabled()?'EMBEDDED':'EXTERNAL'},
    };
  }
}
Injectable()(AgentService);
InjectConnection()(AgentService, undefined, 0);
Inject(PrismaService)(AgentService, undefined, 1);
Inject(DriveArchiveService)(AgentService, undefined, 2);
Cron('0 * * * * *')(
  AgentService.prototype,
  'scheduledTick',
  Object.getOwnPropertyDescriptor(AgentService.prototype, 'scheduledTick'),
);
class AgentController {
  constructor(service) {
    this.service = service;
  }
  get(req) {
    return this.service.get(this.service.requireCandidate(req));
  }
  save(req, body) {
    return this.service.save(this.service.requireCandidate(req), body);
  }
  background(req,body){return this.service.setBackgroundAuthorization(this.service.requireCandidate(req),body);}
  run(req) {
    return this.service.run(this.service.requireCandidate(req));
  }
  task(req, key, body) {
    return this.service.updateTask(
      this.service.requireCandidate(req),
      key,
      body,
    );
  }
  formAssist(req,key,body) { return this.service.formAssist(this.service.requireCandidate(req),key,body); }
  submit(req, key, body) {
    return this.service.submitTask(
      this.service.requireCandidate(req),
      key,
      body,
    );
  }
  manual(req, body) { return this.service.recordManual(this.service.requireCandidate(req), body); }
  manualUpdate(req,key,body) { return this.service.updateManual(this.service.requireCandidate(req),key,body); }
  configure(req,body){
    if(req.user.role!=='ADMIN')throw new ForbiddenException('Admin access required');
    return this.service.setControl(body,req.user.id);
  }
  adminAccounts(req){
    if(req.user.role!=='ADMIN')throw new ForbiddenException('Admin access required');
    return this.service.adminAccounts();
  }
  adminPause(req,userId,body){
    if(req.user.role!=='ADMIN')throw new ForbiddenException('Admin access required');
    return this.service.setUserPause(userId,body,req.user.id);
  }
  adminRun(req,userId){
    if(req.user.role!=='ADMIN')throw new ForbiddenException('Admin access required');
    return this.service.run(userId);
  }
  adminEligibility(req,jobId,body){
    if(req.user.role!=='ADMIN')throw new ForbiddenException('Admin access required');
    return this.service.recordVerifiedEligibility(jobId,body,req.user.id);
  }
  ownReport(req){return this.service.accountReport(this.service.requireCandidate(req));}
  adminReport(req,userId){
    if(req.user.role!=='ADMIN')throw new ForbiddenException('Admin access required');
    return this.service.accountReport(userId);
  }
  adminReconcile(req,userId){
    if(req.user.role!=='ADMIN')throw new ForbiddenException('Admin access required');
    return this.service.accountReport(userId,{reconcile:true});
  }
  admin(req) {
    if (req.user.role !== 'ADMIN')
      throw new ForbiddenException('Admin access required');
    return this.service.adminOverview();
  }
}
Inject(AgentService)(AgentController, undefined, 0);
Controller('agent')(AgentController);
UseGuards(JwtAuthGuard)(AgentController);
const controller = AgentController.prototype;
const route = (decorator, key) =>
  decorator(controller, key, Object.getOwnPropertyDescriptor(controller, key));
route(Get(), 'get');
Req()(controller, 'get', 0);
route(Post('settings'), 'save');
Req()(controller, 'save', 0);
Body()(controller, 'save', 1);
route(Post('background-consent'),'background');Req()(controller,'background',0);Body()(controller,'background',1);
route(Post('run'), 'run');
Req()(controller, 'run', 0);
route(Post('tasks/:key'), 'task');
Req()(controller, 'task', 0);
Param('key')(controller, 'task', 1);
Body()(controller, 'task', 2);
route(Post('tasks/:key/form-assist'), 'formAssist');
Req()(controller,'formAssist',0);
Param('key')(controller,'formAssist',1);
Body()(controller,'formAssist',2);
route(Post('tasks/:key/submit'), 'submit');
Req()(controller, 'submit', 0);
Param('key')(controller, 'submit', 1);
Body()(controller, 'submit', 2);
route(Post('manual'), 'manual');
Req()(controller,'manual',0);
Body()(controller,'manual',1);
route(Post('manual/:key'),'manualUpdate');
Req()(controller,'manualUpdate',0);
Param('key')(controller,'manualUpdate',1);
Body()(controller,'manualUpdate',2);
route(Post('admin/config'),'configure');
Req()(controller,'configure',0);
Body()(controller,'configure',1);
route(Get('admin/accounts'),'adminAccounts');
Req()(controller,'adminAccounts',0);
route(Post('admin/accounts/:userId/pause'),'adminPause');
Req()(controller,'adminPause',0);Param('userId')(controller,'adminPause',1);Body()(controller,'adminPause',2);
route(Post('admin/accounts/:userId/run'),'adminRun');
Req()(controller,'adminRun',0);Param('userId')(controller,'adminRun',1);
route(Post('admin/jobs/:jobId/eligibility'),'adminEligibility');Req()(controller,'adminEligibility',0);Param('jobId')(controller,'adminEligibility',1);Body()(controller,'adminEligibility',2);
route(Get('report'),'ownReport');Req()(controller,'ownReport',0);
route(Get('admin/accounts/:userId/report'),'adminReport');Req()(controller,'adminReport',0);Param('userId')(controller,'adminReport',1);
route(Post('admin/accounts/:userId/reconcile'),'adminReconcile');Req()(controller,'adminReconcile',0);Param('userId')(controller,'adminReconcile',1);
route(Get('admin/overview'), 'admin');
Req()(controller, 'admin', 0);
class AgentModule {}
Module({
  imports: [DriveArchiveModule],
  controllers: [AgentController],
  providers: [AgentService],
  exports: [AgentService],
})(AgentModule);
module.exports = { AgentModule, AgentService, AgentController };
