import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { plainDescription } from '../job-import/plain-description.js';
import { currentOfficialListing } from '../job-import/current-listing.js';
import { PublicQueryCoalescer } from './public-query-coalescer.js';
import { indiaLocations, isVerifiedManualListing, passesManualPolicy } from './manual-feed-policy.js';

@Injectable()
export class SearchService {
  private readonly publicQueries = new PublicQueryCoalescer(64);
  constructor(private readonly prisma: PrismaService) {}

  async searchJobs(_userId: string | undefined, query: string) {
    // Public job keyword lookup, never persist an anonymous user's free-text query.
    return (await this.liveJobs(query || '', '', '', '1')).items;
  }

  async liveJobs(query: string, location: string, type: string, rawPage: string, company='', domain='', mode='') {
    const q=String(query).trim().slice(0,120), place=String(location).trim().slice(0,100);
    const companyName=String(company).trim().slice(0,100), industry=String(domain).trim().slice(0,100);
    const page=Math.min(100,Math.max(1,Math.floor(Number(rawPage)||1)));
    const now=new Date(), limit=20, types=['FULL_TIME','PART_TIME','INTERNSHIP','CONTRACT','FREELANCE'], modes=['REMOTE','HYBRID','ONSITE'];
    const sources=await this.prisma.jobImportSource.findMany({where:{isActive:true,company:{isActive:true}},select:{id:true,companyId:true,provider:true,boardUrl:true,lastSuccessAt:true,nextRunAt:true,lastStatus:true}});
    const fresh=sources.filter(s=>s.lastSuccessAt&&now.getTime()-s.lastSuccessAt.getTime()<36*60*60*1000);
    const lastSuccessAt=sources.reduce<Date|null>((latest,s)=>s.lastSuccessAt&&(!latest||s.lastSuccessAt>latest)?s.lastSuccessAt:latest,null);
    const nextRefreshAt=sources.reduce<Date|null>((earliest,s)=>s.nextRunAt&&(!earliest||s.nextRunAt<earliest)?s.nextRunAt:earliest,null);
    const where:any={status:'ACTIVE',deletedAt:null,sourceName:{in:['GREENHOUSE','LEVER']},expiresAt:{gt:now},importSourceId:{in:fresh.map(s=>s.id)},
      lastSeenAt:{gt:new Date(now.getTime()-36*60*60*1000)},
      AND:[{OR:indiaLocations.map((name:string)=>({location:{contains:name,mode:'insensitive'}}))}],
      ...(types.includes(type)?{employmentType:type}:{}), ...(modes.includes(mode)?{remoteMode:mode}:{}),
      ...(place?{location:{contains:place,mode:'insensitive'}}:{}),
      ...((companyName||industry)?{company:{...(companyName?{name:{contains:companyName,mode:'insensitive'}}:{}),...(industry?{industry:{contains:industry,mode:'insensitive'}}:{})}}:{}),
      ...(q?{OR:[{title:{contains:q,mode:'insensitive'}},{company:{name:{contains:q,mode:'insensitive'}}},{description:{contains:q,mode:'insensitive'}}]}:{})};
    // Simultaneous identical public requests share one verified listing scan only while it is running.
    // Include complete filter identity and source watermark; never reuse completed results.
    const identity={q,place,type,page,companyName,industry,mode,sources:fresh.map(s=>[s.id,s.lastSuccessAt?.toISOString()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))};
    const snapshot=await this.publicQueries.get(identity,async()=> {
      const sourceById=new Map(fresh.map(source=>[source.id,source]));
      const items:any[]=[];
      let total=0, cursor:string|undefined;
      // Apply policy before pagination and counting. Batch reads avoid loading the
      // whole corpus into memory, and never pad pages with unverified listings.
      for(;;) {
        const rows=await this.prisma.job.findMany({where,take:250,...(cursor?{cursor:{id:cursor},skip:1}:{}),
          orderBy:[{createdAt:'desc'},{id:'asc'}],
          select:{id:true,title:true,location:true,remoteMode:true,employmentType:true,sourceName:true,applyUrl:true,description:true,updatedAt:true,lastSeenAt:true,companyId:true,importSourceId:true,company:{select:{name:true,industry:true}}}});
        for(const row of rows) {
          if(!row.importSourceId||!isVerifiedManualListing(row,sourceById.get(row.importSourceId),now))continue;
          if(total>=(page-1)*limit&&items.length<limit) {
            const {companyId,importSourceId,...publicJob}=row;
            items.push(publicJob);
          }
          total++;
        }
        if(rows.length<250)break;
        cursor=rows[rows.length-1].id;
      }
      return {items,total};
    }) as {items:Array<{title:string;description:string|null;[key:string]:unknown}>;total:number};
    const {items,total}=snapshot;
    return {items:items.map(j=>({...j,description:j.description?plainDescription(j.description).slice(0,1600)||null:null})),page,total,limit,
      freshness:{sourceCount:sources.length,freshCount:fresh.length,staleCount:sources.length-fresh.length,failedCount:sources.filter(s=>s.lastStatus==='FAILED').length,lastSuccessAt,nextRefreshAt}};
  }

  async liveDetail(id:string) {
    const listing=await currentOfficialListing(this.prisma,id);
    if(!listing||!passesManualPolicy(listing))throw new NotFoundException('Current official listing unavailable.');
    return listing;
  }

  async getAutocomplete(query: string) {
    // Suggestions are actual fresh public job titles, not another applicant's search history.
    if(typeof query!=='string'||query.trim().length<2)return [];
    const results=await this.liveJobs(query,'','','1');
    return [...new Set(results.items.map(r=>String(r.title||'')).filter(Boolean))].slice(0,5);
  }

  async getRecentSearches(userId: string) {
    const results = await this.prisma.searchQueryLog.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      distinct: ['query'],
      take: 5,
      select: { query: true },
    });

    return results.map((r: any) => r.query);
  }
}
