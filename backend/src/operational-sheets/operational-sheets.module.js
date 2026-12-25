'use strict';
const {Module,Injectable,Inject,Controller,UseGuards,Get,Post,Req,Body,ForbiddenException,BadRequestException,Logger}=require('@nestjs/common');
const {InjectConnection}=require('@nestjs/mongoose');
const {Cron}=require('@nestjs/schedule');
const {randomUUID,createHash}=require('node:crypto');
const {PrismaService}=require('../database/prisma.service.js');
const {JwtAuthGuard}=require('../auth/guards/jwt-auth.guard.js');
const {entitlement}=require('../agent/entitlement.js');
const {belongsToBoard}=require('../job-import/provider-core.js');
const {project}=require('./projection.js');
const {embeddedScheduleEnabled}=require('../agent/worker-role.js');
const {settings,configured,OperationalGoogleClient}=require('./google-client.js');
const JOB='authoritative-operational-projection',CONSENT_VERSION='2026-12-24-v1';
const REFRESH_MS=5*60*1000,LEASE_MS=5*60*1000;
const delay=attempt=>Math.min(30*60*1000,30*1000*2**Math.min(attempt,6));
const timezone=()=>{try{const z=process.env.AGENT_TIMEZONE||'Asia/Kolkata';new Intl.DateTimeFormat('en',{timeZone:z});return z;}catch{return 'Asia/Kolkata'}};
const dailyLimit=()=>{const n=Number(process.env.AGENT_DAILY_SUBMIT_LIMIT||5);return Number.isInteger(n)&&n>=1&&n<=10?n:5;};
class OperationalSheetsService{
 constructor(connection,prisma){
  this.connection=connection;this.prisma=prisma;
  this.consents=connection.collection('operational_sheets_consents');
  this.outbox=connection.collection('operational_sheets_outbox');
  this.users=connection.collection('users');
  this.accounts=connection.collection('application_agent_accounts');
  this.ledgers=connection.collection('application_automation_ledgers');
  this.config=settings();this.client=new OperationalGoogleClient(this.config);
  this.logger=new Logger('OperationalSheets');
 }
 async onModuleInit(){
  await this.consents.createIndex({userId:1},{unique:true});
  await this.consents.createIndex({enabled:1,userId:1});
  await this.outbox.updateOne({_id:JOB},{$setOnInsert:{generation:0,nextAt:new Date(),failures:0,status:'PENDING'}},{upsert:true});
 }
 candidate(req){if(req.user?.role!=='USER')throw new ForbiddenException('Candidate access required');return String(req.user.id)}
 admin(req){if(req.user?.role!=='ADMIN'||(configured(this.config)&&String(req.user.email).toLowerCase()!==(process.env.OPERATIONAL_SHEETS_ADMIN_LOGIN_EMAIL||this.config.owner).toLowerCase()))throw new ForbiddenException('Designated administrator access required');}
 async markDirty({privacy=false}={}){
  // One durable coalescing outbox event. Source Mongo/SQL remains authoritative;
  // periodic full reconcile repairs missed triggers or external edits.
  await this.outbox.updateOne({_id:JOB},{$set:{nextAt:new Date(),status:'PENDING',...(privacy?{privacyPurgeRequested:true}:{})},$inc:{generation:1}},{upsert:true});
 }
 async own(id){
  const consent=await this.consents.findOne({userId:id});
  return {configured:configured(this.config),enabled:consent?.enabled===true,updatedAt:consent?.updatedAt||null,noticeVersion:CONSENT_VERSION,notice:'Opt-in separately to share your name, email, job preferences, and application progress with the private designated-owner operational workbook. No passwords, private resume links, or employer response contents. Revoking stops future inclusion and schedules removal from the workbook when reachable; this is not employer-submission consent.'};
 }
 async consent(id,body){
  if(typeof body?.enabled!=='boolean'||(body.enabled&&body.noticeVersion!==CONSENT_VERSION))throw new BadRequestException('Explicit operational Sheets consent and current notice version required.');
  const user=await this.users.findOne({_id:id,role:'USER',isActive:true},{projection:{_id:1}});
  if(!user)throw new ForbiddenException('Active candidate required');
  const now=new Date();
  await this.consents.updateOne({userId:id},{$set:{enabled:body.enabled,noticeVersion:CONSENT_VERSION,updatedAt:now,...(body.enabled?{consentedAt:now}:{revokedAt:now})},$inc:{revision:1},$setOnInsert:{userId:id}},{upsert:true});
  await this.markDirty({privacy:body.enabled===false});
  return this.own(id);
 }
 async adminStatus(){
  const o=await this.outbox.findOne({_id:JOB});
  return {configured:configured(this.config),status:configured(this.config)?o?.status||'PENDING':'DISABLED',generation:o?.generation||0,syncedGeneration:o?.syncedGeneration??null,attempts:o?.attempts||0,consecutiveFailures:o?.failures||0,nextAt:o?.nextAt||null,lastSuccessAt:o?.lastSuccessAt||null,lastAttemptAt:o?.lastAttemptAt||null,rowCount:o?.rowCount||0,lastError:o?.lastError||null};
 }
 async consentFingerprint(){
  const cs=await this.consents.find({enabled:true,noticeVersion:CONSENT_VERSION},{projection:{userId:1,revision:1,_id:0}}).sort({userId:1}).limit(1001).toArray();
  if(cs.length>1000)throw Error('Consent projection exceeds safety bound.');
  return {cs,key:createHash('sha256').update(JSON.stringify(cs)).digest('hex')};
 }
 async generate(){
  const now=new Date(),{cs,key}=await this.consentFingerprint(),ids=cs.map(c=>c.userId);
  // Retrieve only explicitly consented candidates; never select passwordHash,
  // raw profile/answer objects, resume storage references, phone or documents.
  const candidates=await this.users.find({_id:{$in:ids},role:'USER',isActive:true},{projection:{_id:1,role:1,isActive:1,fullName:1,email:1,skills:1,experienceYears:1,experience:1,expectedPackageInternship:1,expectedPackageFullTime:1,expectedPackagePartTime:1,'preferences.minimumSalary':1,'preferences.salaryCurrency':1}}).toArray();
  const entries=[];
  for(const p of candidates){
   const id=String(p._id),[account,ledger,access]=await Promise.all([
    this.accounts.findOne({userId:id},{projection:{_id:0,'settings.roles':1,'settings.skills':1,'settings.locations':1,'settings.employmentTypes':1,'settings.enabled':1,'settings.consent':1,lastRunAt:1,nextRunAt:1,'pipeline.id':1,'pipeline.status':1,'pipeline.startedAt':1,'pipeline.finishedAt':1,'pipeline.considered':1,'pipeline.matched':1,'pipeline.duplicatesSkipped':1,'pipeline.stages.name':1,'pipeline.stages.at':1,'runHistory.id':1,'runHistory.status':1,'runHistory.startedAt':1,'runHistory.finishedAt':1,'runHistory.considered':1,'runHistory.matched':1,'runHistory.duplicatesSkipped':1,'runHistory.stages.name':1,'runHistory.stages.at':1,runAttempts:1,'tasks.key':1,'tasks.reservationId':1,'tasks.company':1,'tasks.companyId':1,'tasks.title':1,'tasks.jobId':1,'tasks.applicationUrl':1,'tasks.location':1,'tasks.employmentType':1,'tasks.score':1,'tasks.method':1,'tasks.state':1,'tasks.resumeVersion':1,'tasks.updatedAt':1,adminPaused:1}}),
    this.ledgers.findOne({_id:id},{projection:{_id:0,timezone:1,'reservations.reservationId':1,'reservations.companyId':1,'reservations.companyName':1,'reservations.jobId':1,'reservations.applicationUrl':1,'reservations.state':1,'reservations.createdAt':1,'reservations.updatedAt':1,'reservations.dispatchedAt':1,'reservations.verifiedAt':1,'reservations.receipt':1}}),
    entitlement(this.connection,id,now),
   ]);
   if(access.reason==='ENTITLEMENT_UNAVAILABLE')throw Error('Entitlement lookup unavailable; no incomplete projection.');
   const {loadArchivedTasks,merge}=require('../agent/task-archive.js');
   const archived=await loadArchivedTasks(this.connection,id);
   entries.push({id,consent:true,profile:p,account:{...account,tasks:merge(account?.tasks||[],archived)},ledger,access:{...access,dailySubmitLimit:dailyLimit()}});
  }
  const sources=await this.prisma.jobImportSource.findMany({where:{isActive:true,lastSuccessAt:{gte:new Date(now.getTime()-36*60*60*1000)},provider:{in:['GREENHOUSE','LEVER']},company:{isActive:true}},select:{id:true,companyId:true,provider:true,boardUrl:true}});
  const map=new Map(sources.map(s=>[s.id,s]));
  const jobs=await this.prisma.job.findMany({where:{importSourceId:{in:sources.map(s=>s.id)},status:'ACTIVE',deletedAt:null,OR:[{expiresAt:null},{expiresAt:{gte:now}}]},select:{id:true,companyId:true,company:{select:{name:true}},title:true,description:true,applyUrl:true,sourceName:true,skills:true,experienceRequired:true,location:true,employmentType:true,salaryMin:true,salaryMax:true,salaryCurrency:true,createdAt:true,expiresAt:true,importSourceId:true},take:5001,orderBy:{id:'asc'}});
  if(jobs.length>5000)throw Error('Public job projection exceeds safety bound.');
  const verified=jobs.filter(j=>{const s=map.get(j.importSourceId);return s&&s.companyId===j.companyId&&s.provider===j.sourceName&&belongsToBoard(s.provider,s.boardUrl,j.applyUrl)});
  const result=project(entries,verified,now,timezone());return {...result,consentKey:key,activeIds:candidates.map(c=>String(c._id)).sort()};
 }
 async requeueAfterPossibleStaleWrite(lease){
  // We may have completed an old external write after the lease expired and a
  // different worker synced. Fence only our own lease. If it has already been
  // stolen, mark the generation dirty without touching the other worker's lease.
  const result=await this.outbox.updateOne({_id:JOB,lease},{$set:{status:'PENDING',nextAt:new Date()},$unset:{lease:1,leaseUntil:1}});
  if(!result.modifiedCount)await this.markDirty();
 }
 async privacyBlank(state,lease){
  // If source projection cannot be built after a revocation, prefer clearing the
  // machine-owned projection to retaining revoked PII in the external workbook.
  // A known consent-key change also covers a crash between consent and dirty event.
  let needed=state.privacyPurgeRequested===true;
  if(!needed&&state.syncedConsentKey){
   const consent=await this.consentFingerprint();
   needed=consent.key!==state.syncedConsentKey;
  }
  if(!needed)return false;
  const empty=project([],[],new Date(),timezone());
  const current=()=>this.outbox.findOne({_id:JOB,lease,generation:state.generation,leaseUntil:{$gt:new Date()}},{projection:{_id:1}}).then(Boolean);
  await this.client.replace(empty,current);
  const result=await this.outbox.updateOne({_id:JOB,lease,generation:state.generation},{$set:{status:'RETRY_PENDING',failures:(state.failures||0)+1,rowCount:0,nextAt:new Date(Date.now()+delay((state.failures||0)+1)),lastError:'Private projection cleared after consent change; source reconciliation remains pending.',privacyPurgeRequested:false,lastPrivacyClearAt:new Date()},$unset:{lease:1,leaseUntil:1,syncedConsentKey:1}});
  if(!result.modifiedCount){await this.requeueAfterPossibleStaleWrite(lease);return 'PENDING';}
  return 'RETRY_PENDING';
 }
 async scheduledReconcile(){if(embeddedScheduleEnabled())return this.reconcile();}
 async reconcile(){
  if(!configured(this.config))return {status:'DISABLED'};
  const now=new Date(),lease=randomUUID();
  const state=await this.outbox.findOneAndUpdate({_id:JOB,nextAt:{$lte:now},$or:[{leaseUntil:{$exists:false}},{leaseUntil:{$lte:now}}]},{$set:{lease,leaseUntil:new Date(now.getTime()+LEASE_MS),status:'RUNNING',lastAttemptAt:now},$inc:{attempts:1}},{returnDocument:'after'});
  if(!state)return {status:'NOT_DUE'};
  let writeStarted=false;
  try{
   let snap;
   try{snap=await this.generate();}catch(e){
    writeStarted=true;
    const blank=await this.privacyBlank(state,lease);
    if(blank)return {status:blank};
    writeStarted=false;throw e;
   }
   const stillConsented=async()=>{
    const [current,consent,active]=await Promise.all([
     this.outbox.findOne({_id:JOB,lease,leaseUntil:{$gt:new Date()},generation:state.generation},{projection:{_id:1}}),
     this.consentFingerprint(),
     this.users.find({_id:{$in:snap.activeIds},role:'USER',isActive:true},{projection:{_id:1}}).toArray()
    ]);
    return !!current&&consent.key===snap.consentKey&&active.map(x=>String(x._id)).sort().join('\0')===snap.activeIds.join('\0');
   };
   writeStarted=true;
   await this.client.replace(snap,stillConsented);
   const ended=new Date();
   const result=await this.outbox.updateOne({_id:JOB,lease,generation:state.generation},{$set:{status:'SYNCED',syncedGeneration:state.generation,digest:snap.digest,syncedConsentKey:snap.consentKey,privacyPurgeRequested:false,rowCount:snap.count-6,lastSuccessAt:ended,nextAt:new Date(ended.getTime()+REFRESH_MS),failures:0,lastError:null},$unset:{lease:1,leaseUntil:1}});
   // New consent events arrived during a live request: retain dirty generation
   // and reconcile promptly (a cloud call already in flight cannot be undone).
   if(!result.modifiedCount)await this.requeueAfterPossibleStaleWrite(lease);
   return {status:result.modifiedCount?'SYNCED':'PENDING'};
  }catch(e){
   // Do not expose API response bodies, credentials, applicant data, or IDs.
   const failures=(state.failures||0)+1;
   const result=await this.outbox.updateOne({_id:JOB,lease,generation:state.generation},{$set:{status:'RETRY_PENDING',failures,nextAt:new Date(Date.now()+delay(failures)),lastError:'Reconciliation failed; authoritative data retained. Verify private workbook schema, ACL and connectivity.'},$unset:{lease:1,leaseUntil:1}});
   if(!result.modifiedCount){
    if(writeStarted)await this.requeueAfterPossibleStaleWrite(lease);
    else await this.outbox.updateOne({_id:JOB,lease},{$set:{status:'PENDING',nextAt:new Date()},$unset:{lease:1,leaseUntil:1}});
    return {status:'PENDING'};
   }
   this.logger.warn('Operational workbook reconciliation failed; retry scheduled.');
   return {status:'RETRY_PENDING'};
  }
 }
}
Injectable()(OperationalSheetsService);
InjectConnection()(OperationalSheetsService,undefined,0);Inject(PrismaService)(OperationalSheetsService,undefined,1);
Cron('0 * * * * *')(OperationalSheetsService.prototype,'scheduledReconcile',Object.getOwnPropertyDescriptor(OperationalSheetsService.prototype,'scheduledReconcile'));
class OperationalSheetsController{
 constructor(service){this.service=service}
 own(req){return this.service.own(this.service.candidate(req))}
 consent(req,body){return this.service.consent(this.service.candidate(req),body)}
 status(req){this.service.admin(req);return this.service.adminStatus()}
 async retry(req){this.service.admin(req);if(!configured(this.service.config))throw new BadRequestException('Operational Sheets disabled.');await this.service.markDirty();return {status:'QUEUED'}}
}
Controller('operational-sheets')(OperationalSheetsController);
UseGuards(JwtAuthGuard)(OperationalSheetsController);
Inject(OperationalSheetsService)(OperationalSheetsController,undefined,0);
const proto=OperationalSheetsController.prototype,route=(dec,k)=>dec(proto,k,Object.getOwnPropertyDescriptor(proto,k));
route(Get('consent'),'own');Req()(proto,'own',0);
route(Post('consent'),'consent');Req()(proto,'consent',0);Body()(proto,'consent',1);
route(Get('admin/status'),'status');Req()(proto,'status',0);
route(Post('admin/retry'),'retry');Req()(proto,'retry',0);
class OperationalSheetsModule{}
Module({controllers:[OperationalSheetsController],providers:[OperationalSheetsService],exports:[OperationalSheetsService]})(OperationalSheetsModule);
module.exports={OperationalSheetsModule,OperationalSheetsService,OperationalSheetsController,CONSENT_VERSION};
