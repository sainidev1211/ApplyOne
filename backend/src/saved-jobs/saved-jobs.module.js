'use strict';
const { Module, Controller, Get, Post, Delete, Patch, Body, Param, Query, Req, UseGuards, Injectable, Inject, BadRequestException, ForbiddenException, NotFoundException, ConflictException }=require('@nestjs/common');
const { InjectConnection }=require('@nestjs/mongoose');
const { PrismaService }=require('../database/prisma.service.js');
const { JwtAuthGuard }=require('../auth/guards/jwt-auth.guard.js');
const { officialUrl }=require('../agent/manual-core.js');
const { belongsToBoard }=require('../job-import/provider-core.js');
const PAGE_SIZE=50, FRESH_MS=36*60*60*1000;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function id(value){if(typeof value!=='string'||!uuid.test(value))throw new BadRequestException('Invalid job identifier.');return value.toLowerCase();}
function metadata(body,now=new Date()){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['notes','followUpDate'].includes(k)))throw new BadRequestException('Invalid watchlist update.');
  const patch={};
  if('notes' in body){
    if(typeof body.notes!=='string'||body.notes.length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body.notes))throw new BadRequestException('Notes must be text, up to 500 characters.');
    patch.notes=body.notes.trim();
  }
  if('followUpDate' in body){
    if(body.followUpDate===null||body.followUpDate==='')patch.followUpDate=null;
    else{
      if(typeof body.followUpDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(body.followUpDate))throw new BadRequestException('Use YYYY-MM-DD for follow-up date.');
      const d=new Date(body.followUpDate+'T00:00:00.000Z');
      if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==body.followUpDate||+d<Date.UTC(2000,0,1)||+d>+now+366*86400000)throw new BadRequestException('Follow-up date is invalid or more than one year away.');
      patch.followUpDate=body.followUpDate;
    }
  }return patch;
}
const dateMs=v=>v?new Date(v).getTime():NaN;
const select={id:true,companyId:true,title:true,location:true,remoteMode:true,employmentType:true,applyUrl:true,sourceName:true,importSourceId:true,lastSeenAt:true,status:true,expiresAt:true,deletedAt:true,company:{select:{name:true,isActive:true}}};
function vetted(job,source){
  if(!job||job.deletedAt||!['GREENHOUSE','LEVER'].includes(job.sourceName)||!source||source.provider!==job.sourceName||source.companyId!==job.companyId)return null;
  const link=officialUrl(job.applyUrl);
  return link&&belongsToBoard(job.sourceName,source.boardUrl,link)?link:null;
}
function statusFor(job,source,now){
  if(!job||job.deletedAt||!vetted(job,source))return 'NO_LONGER_AVAILABLE';
  if(job.status==='CLOSED'||job.status==='EXPIRED')return 'CLOSED';
  if(job.status!=='ACTIVE')return 'NO_LONGER_AVAILABLE';
  const refresh=dateMs(source.lastSuccessAt),expiry=dateMs(job.expiresAt),seen=dateMs(job.lastSeenAt);
  if(!source.isActive||!job.company?.isActive||!Number.isFinite(refresh)||refresh>+now||+now-refresh>=FRESH_MS||!Number.isFinite(seen)||+now-seen>=FRESH_MS||seen>+now||!Number.isFinite(expiry)||expiry<=+now)return 'STALE';
  return 'OPEN';
}
function summary(job){return {title:job.title,company:job.company?.name||'',location:job.location||null,remoteMode:job.remoteMode,employmentType:job.employmentType,sourceName:job.sourceName};}
class SavedJobsService {
  constructor(connection,prisma){this.saved=connection.collection('candidate_saved_jobs');this.prisma=prisma;}
  async onModuleInit(){await this.saved.createIndex({userId:1,jobId:1},{unique:true});await this.saved.createIndex({userId:1,savedAt:-1,jobId:1});}
  async resolve(ids){
    if(!ids.length)return {jobs:new Map(),sources:new Map()};
    const jobs=await this.prisma.job.findMany({where:{id:{in:ids}},select});
    const sourceIds=[...new Set(jobs.map(j=>j.importSourceId).filter(Boolean))];
    const sources=sourceIds.length?await this.prisma.jobImportSource.findMany({where:{id:{in:sourceIds}},select:{id:true,companyId:true,provider:true,boardUrl:true,isActive:true,lastSuccessAt:true}}):[];
    return {jobs:new Map(jobs.map(j=>[j.id,j])),sources:new Map(sources.map(s=>[s.id,s]))};
  }
  async save(userId,jobId){
    const jid=id(jobId);
    // Preserve notes/date on repeat taps; an already-saved listing can remain
    // watched even if subsequently closed.
    if(await this.saved.findOne({userId,jobId:jid},{projection:{_id:1}}))return {saved:true};
    const {jobs,sources}=await this.resolve([jid]),job=jobs.get(jid),source=sources.get(job?.importSourceId),now=new Date();
    if(statusFor(job,source,now)!=='OPEN')throw new ConflictException('Only current official listings can be saved.');
    try{await this.saved.updateOne({userId,jobId:jid},{$setOnInsert:{userId,jobId:jid,savedAt:now,updatedAt:now,notes:'',followUpDate:null,snapshot:summary(job)}},{upsert:true});}
    catch(e){if(e?.code!==11000)throw e;}
    return {saved:true};
  }
  async remove(userId,jobId){await this.saved.deleteOne({userId,jobId:id(jobId)});return {saved:false};}
  async edit(userId,jobId,body){
    const jid=id(jobId),patch=metadata(body);
    const result=await this.saved.updateOne({userId,jobId:jid},{$set:{...patch,updatedAt:new Date()}});
    if(!result.matchedCount)throw new NotFoundException('Saved job not found.');
    return {updated:true};
  }
  async contains(userId,body){
    if(!Array.isArray(body?.jobIds)||body.jobIds.length>50)throw new BadRequestException('Provide at most 50 job identifiers.');
    const ids=[...new Set(body.jobIds.map(id))];
    const rows=await this.saved.find({userId,jobId:{$in:ids}},{projection:{jobId:1,_id:0}}).toArray();
    return {jobIds:rows.map(r=>r.jobId)};
  }
  async list(userId,rawPage){
    const parsed=Number(rawPage||1),page=Number.isSafeInteger(parsed)&&parsed>0&&parsed<=200?parsed:1;
    const [records,total]=await Promise.all([this.saved.find({userId},{projection:{_id:0,userId:0}}).sort({savedAt:-1,jobId:1}).skip((page-1)*PAGE_SIZE).limit(PAGE_SIZE).toArray(),this.saved.countDocuments({userId})]);
    const {jobs,sources}=await this.resolve(records.map(r=>r.jobId)),now=new Date(),today=now.toISOString().slice(0,10);
    return {page,limit:PAGE_SIZE,total,items:records.map(r=>{
      const job=jobs.get(r.jobId),source=sources.get(job?.importSourceId),status=statusFor(job,source,now);
      return {...(status!=='NO_LONGER_AVAILABLE'?summary(job):r.snapshot),jobId:r.jobId,savedAt:r.savedAt,notes:r.notes||'',followUpDate:r.followUpDate||null,due:Boolean(r.followUpDate&&r.followUpDate<=today),status,
        lastSourceRefresh:source?.lastSuccessAt||null,lastSeenAt:job?.lastSeenAt||null,
        // Do not offer an apply action for closed, missing or stale entries.
        applyUrl:status==='OPEN'?vetted(job,source):null};
    })};
  }
}
Injectable()(SavedJobsService);InjectConnection()(SavedJobsService,undefined,0);Inject(PrismaService)(SavedJobsService,undefined,1);
class SavedJobsController {
  constructor(service){this.service=service;}
  owner(req){if(req.user?.role!=='USER'||typeof req.user.id!=='string'||!req.user.id)throw new ForbiddenException('Only candidates can access a saved jobs watchlist.');return req.user.id;}
  list(req,page){return this.service.list(this.owner(req),page);}
  contains(req,body){return this.service.contains(this.owner(req),body);}
  save(req,jobId){return this.service.save(this.owner(req),jobId);}
  edit(req,jobId,body){return this.service.edit(this.owner(req),jobId,body);}
  remove(req,jobId){return this.service.remove(this.owner(req),jobId);}
}
Controller('saved-jobs')(SavedJobsController);Inject(SavedJobsService)(SavedJobsController,undefined,0);UseGuards(JwtAuthGuard)(SavedJobsController);
const c=SavedJobsController.prototype,route=(d,k)=>d(c,k,Object.getOwnPropertyDescriptor(c,k));
route(Get(),'list');Req()(c,'list',0);Query('page')(c,'list',1);
route(Post('contains'),'contains');Req()(c,'contains',0);Body()(c,'contains',1);
route(Post(':jobId'),'save');Req()(c,'save',0);Param('jobId')(c,'save',1);
route(Patch(':jobId'),'edit');Req()(c,'edit',0);Param('jobId')(c,'edit',1);Body()(c,'edit',2);
route(Delete(':jobId'),'remove');Req()(c,'remove',0);Param('jobId')(c,'remove',1);
class SavedJobsModule {}
Module({controllers:[SavedJobsController],providers:[SavedJobsService]})(SavedJobsModule);
module.exports={SavedJobsModule,SavedJobsController,SavedJobsService,statusFor,metadata};
