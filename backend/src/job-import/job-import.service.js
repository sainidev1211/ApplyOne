'use strict';
const { Injectable, Inject, Logger, BadRequestException } = require('@nestjs/common');
const { randomUUID } = require('node:crypto');
const { PrismaService } = require('../database/prisma.service.js');
const { fetchBoard, sourceEndpoint, belongsToBoard } = require('./provider-core.js');
const { planImport, chunks, contentSelect, sameContent } = require('./reconcile-core.js');
const REFRESH_MS = 6 * 60 * 60 * 1000;
const PROCESS_IMPORT_LIMIT=2;
const MIN_ATTEMPT_MS = 10 * 60 * 1000;
const LEASE_MS = 2 * 60 * 1000;
const LISTING_FRESH_MS = 36 * 60 * 60 * 1000;
const add = (now, ms) => new Date(now.getTime() + ms);
const backoffMs = failures => Math.min(REFRESH_MS, MIN_ATTEMPT_MS * 2 ** Math.min(6, Math.max(0, failures - 1)));
function dueWhere(now, manual = false) {
  return {isActive:true, AND:[
    {OR:[{leaseUntil:null},{leaseUntil:{lte:now}}]},
    {OR:[{lastRunAt:null},{lastRunAt:{lte:add(now,-MIN_ATTEMPT_MS)}}]},
    ...(manual ? [{OR:[{lastStatus:{not:'FAILED'}},{lastStatus:null},{nextRunAt:null},{nextRunAt:{lte:now}}]}] : [{OR:[{nextRunAt:null},{nextRunAt:{lte:now}}]}])
  ]};
}
const cleanError = err => err instanceof Error && /^(ATS|Invalid listing|Malformed|Incomplete|Unexpected ATS|Board exceeds)/.test(err.message)
  ? err.message.slice(0,220) : 'Refresh failed or lease lost. Previously seen listings were not closed.';
const publicSource = (row, now) => ({
  ...row,
  stale: !row.lastSuccessAt || new Date(row.lastSuccessAt).getTime() < now.getTime()-LISTING_FRESH_MS,
});
class JobImportService {
  constructor(prisma, fetcher = fetchBoard, clock = () => new Date()) {
    this.prisma = prisma;
    this.fetcher = fetcher;
    this.clock = clock;
    this.activeSources=new Set();
    this.dueRunning=false;
    this.logger = new Logger(JobImportService.name);
  }
  async listSources() {
    const rows = await this.prisma.jobImportSource.findMany({
      select: {id:true,companyId:true,provider:true,boardUrl:true,isActive:true,lastRunAt:true,lastSuccessAt:true,nextRunAt:true,lastStatus:true,failureCount:true,leaseUntil:true,company:{select:{name:true}},logs:{take:1,orderBy:{createdAt:'desc'}}},
      take:100,orderBy:{createdAt:'desc'},
    });
    return rows.map(r=>publicSource(r,this.clock()));
  }
  async createSource(data) {
    if (!data || typeof data.companyId!=='string' || typeof data.provider!=='string' || typeof data.boardUrl!=='string') throw new BadRequestException('Company, provider and official board URL required');
    let boardKey;
    try { boardKey = sourceEndpoint(data.provider,data.boardUrl); } catch { throw new BadRequestException('Only official Greenhouse and Lever board URLs are supported'); }
    const company = await this.prisma.company.findUnique({where:{id:data.companyId}});
    if (!company || !company.isActive) throw new BadRequestException('Active company not found');
    // Check legacy nullable keys and canonical equivalence before adding a new source.
    const sources=await this.prisma.jobImportSource.findMany({where:{provider:data.provider},select:{id:true,companyId:true,provider:true,boardUrl:true,boardKey:true}});
    const duplicate=sources.find(s=>{
      try {return s.boardKey===boardKey||sourceEndpoint(s.provider,s.boardUrl)===boardKey;} catch {return false;}
    });
    if(duplicate){
      if(duplicate.companyId!==data.companyId)throw new BadRequestException('This official board already belongs to another configured company.');
      return this.prisma.jobImportSource.findUnique({where:{id:duplicate.id}});
    }
    try{
      return await this.prisma.jobImportSource.create({data:{companyId:data.companyId,provider:data.provider,boardUrl:data.boardUrl,boardKey,isActive:true,nextRunAt:this.clock()}});
    }catch(e){
      if(e?.code==='P2002')throw new BadRequestException('This official board is already configured.');
      throw e;
    }
  }
  async runDueSources() {
    if(this.dueRunning)return {status:'BUSY',sources:0,successful:0,failed:0,skipped:0};
    this.dueRunning=true;
    try{
      const rows=await this.prisma.jobImportSource.findMany({where:dueWhere(this.clock()),select:{id:true},orderBy:[{nextRunAt:{sort:'asc',nulls:'first'}},{createdAt:'asc'}],take:3});
      let successful=0,failed=0,skipped=0;
      for(const row of rows){
        try{const result=await this.importJobs(row.id,false);if(result.status==='SUCCESS')successful++;else if(result.status==='FAILED')failed++;else skipped++;}catch{failed++;this.logger.warn('Scheduled official source refresh could not run.');}
      }
      return {status:failed?'PARTIAL':'SUCCESS',sources:rows.length,successful,failed,skipped};
    }finally{this.dueRunning=false;}
  }
  async importJobs(sourceId,manual=true){
    // Process-local pressure cap across both admin and scheduled refresh triggers.
    // Distributed workers still require the durable per-source SQL lease below.
    if(this.activeSources.has(sourceId)||this.activeSources.size>=PROCESS_IMPORT_LIMIT){
      const latest=await this.prisma.jobImportSource.findUnique({where:{id:sourceId}});
      if(!latest||!latest.isActive)throw new BadRequestException('Active source not found');
      return {status:'SKIPPED',jobsAdded:0,jobsUpdated:0,jobsChanged:0,jobsUnchanged:0,jobsClosed:0,errorMessage:'Importer process is busy or this source is already being refreshed. Try again later.',nextRunAt:latest.nextRunAt||null};
    }
    this.activeSources.add(sourceId);
    try{return await this.importWithLease(sourceId,manual);}finally{this.activeSources.delete(sourceId);}
  }
  async importWithLease(sourceId, manual=true) {
    const source=await this.prisma.jobImportSource.findUnique({where:{id:sourceId}});
    if(!source||!source.isActive)throw new BadRequestException('Active source not found');
    const started=this.clock();
    const leaseToken=randomUUID();
    let boardKey;
    try { boardKey=sourceEndpoint(source.provider,source.boardUrl); }
    catch{throw new BadRequestException('Invalid official board URL; update the configuration.');}
    const claim=await this.prisma.jobImportSource.updateMany({
      where:{id:sourceId,...dueWhere(started,manual)},
      data:{leaseToken,leaseUntil:add(started,LEASE_MS),lastRunAt:started,lastStatus:'RUNNING'}
    });
    if(claim.count!==1){
      const latest=await this.prisma.jobImportSource.findUnique({where:{id:sourceId}});
      return {status:'SKIPPED',jobsAdded:0,jobsUpdated:0,jobsClosed:0,errorMessage:'Refresh already running, not due, or retry cooldown active.',nextRunAt:latest?.nextRunAt||null};
    }
    let nextRunAt;
    try{
      // Never attach credentials or applicant data to this fixed provider GET.
      const imports=await this.fetcher(source.provider,source.boardUrl,source.companyId);
      const completed=this.clock();
      nextRunAt=add(completed,REFRESH_MS);
      const result=await this.prisma.$transaction(async tx=>{
        // Claim the source row before any job writes; a stale worker cannot publish.
        const fenced=await tx.jobImportSource.updateMany({
          where:{id:sourceId,isActive:true,leaseToken,leaseUntil:{gt:completed}},
          data:{boardKey,lastStatus:'SUCCESS',lastSuccessAt:completed,nextRunAt,failureCount:0,leaseToken:null,leaseUntil:null}
        });
        if(fenced.count!==1) throw Error('Refresh lease expired');
        // Adopt historical rows only when source attribution is exact, never another board's jobs.
        const existing=await tx.job.findMany({
          where:{companyId:source.companyId,sourceName:source.provider,OR:[{importSourceId:sourceId},{importSourceId:null}]},
          select:{id:true,importSourceId:true,sourceUrl:true,applyUrl:true}
        });
        const owned=existing.filter(j=>j.importSourceId===sourceId||belongsToBoard(source.provider,source.boardUrl,j.sourceUrl||j.applyUrl));
        const plan=planImport(owned,imports,source);
        const legacyIds=owned.filter(j=>!j.importSourceId).map(j=>j.id);
        // Only successful complete snapshot reaches transactional attribution. Every write verifies source ownership.
        for(const ids of chunks(legacyIds)){
          const adopted=await tx.job.updateMany({where:{id:{in:ids},importSourceId:null},data:{importSourceId:sourceId}});
          if(adopted.count!==ids.length)throw Error('Source attribution conflict');
        }
        const freshness={importSourceId:sourceId,lastSeenAt:completed,expiresAt:add(completed,LISTING_FRESH_MS),status:'ACTIVE',deletedAt:null};
        let jobsAdded=0,jobsUpdated=0,jobsChanged=0,jobsUnchanged=0;
        // Load content only for snapshot matches, not every archived historical row. Compare real stored fields,
        // not a hash that might be stale after an administrator's edit. A timestamp fence rejects concurrent changes.
        for(const entries of chunks(plan.existing)){
          const stored=await tx.job.findMany({where:{id:{in:entries.map(e=>e.id)},importSourceId:sourceId},select:contentSelect});
          const storedById=new Map(stored.map(j=>[j.id,j]));
          const unchanged=[];
          for(const entry of entries){
            const row=storedById.get(entry.id);
            if(!row||!(row.updatedAt instanceof Date))throw Error('Source ownership conflict');
            const fence={id:entry.id,updatedAt:row.updatedAt};
            if(sameContent(row,entry.content)){unchanged.push(fence);continue;}
            const update=await tx.job.updateMany({where:{...fence,importSourceId:sourceId},data:{...entry.content,...freshness}});
            if(update.count!==1)throw Error('Source ownership or content conflict');
            jobsUpdated++;jobsChanged++;
          }
          if(unchanged.length){
            const refreshed=await tx.job.updateMany({where:{importSourceId:sourceId,OR:unchanged},data:freshness});
            if(refreshed.count!==unchanged.length)throw Error('Source ownership or content conflict');
            jobsUpdated+=refreshed.count;jobsUnchanged+=refreshed.count;
          }
        }
        // Never skip duplicate IDs. Any collision with another board rolls back the entire snapshot.
        for(const entries of chunks(plan.added)){
          const created=await tx.job.createMany({data:entries.map(e=>({id:e.id,...e.content,...freshness}))});
          if(created.count!==entries.length)throw Error('Source insertion conflict');
          jobsAdded+=created.count;
        }
        const seen=plan.seen;
        const closed=await tx.job.updateMany({where:{importSourceId:sourceId,status:{not:'CLOSED'},...(seen.length?{id:{notIn:seen}}:{})},data:{status:'CLOSED'}});
        await tx.jobImportLog.create({data:{sourceId,status:'SUCCESS',jobsAdded,jobsUpdated,jobsChanged,jobsUnchanged,jobsClosed:closed.count,errorMessage:null}});
        return {status:'SUCCESS',jobsAdded,jobsUpdated,jobsChanged,jobsUnchanged,jobsClosed:closed.count,errorMessage:null,nextRunAt};
      },{maxWait:5000,timeout:60000});
      return result;
    }catch(err){
      const completed=this.clock();
      const failures=(source.failureCount||0)+1;
      nextRunAt=add(completed,backoffMs(failures));
      const errorMessage=cleanError(err);
      try{
        await this.prisma.$transaction(async tx=>{
          const update=await tx.jobImportSource.updateMany({
            where:{id:sourceId,leaseToken},data:{lastStatus:'FAILED',failureCount:failures,nextRunAt,leaseToken:null,leaseUntil:null}
          });
          if(update.count)await tx.jobImportLog.create({data:{sourceId,status:'FAILED',jobsAdded:0,jobsUpdated:0,jobsChanged:0,jobsUnchanged:0,jobsClosed:0,errorMessage}});
        });
      }catch{this.logger.warn('Could not save failed refresh status; lease will expire.');}
      this.logger.warn('Official board refresh failed; no listing reconciliation was performed.');
      return {status:'FAILED',jobsAdded:0,jobsUpdated:0,jobsClosed:0,errorMessage,nextRunAt};
    }
  }
}
Injectable()(JobImportService);
Inject(PrismaService)(JobImportService,undefined,0);
module.exports={JobImportService,dueWhere,backoffMs,REFRESH_MS,MIN_ATTEMPT_MS,PROCESS_IMPORT_LIMIT};
