'use strict';
// Explicit local-only maintenance: use the normal leased importer for existing
// official public sources. No applicant data, credentials or employer submissions.
const assert=require('node:assert/strict');
const {PrismaService}=require('../dist/src/database/prisma.service.js');
const {JobImportService}=require('../dist/src/job-import/job-import.service.js');
const {fetchBoard,sourceEndpoint,sourceDescription}=require('../dist/src/job-import/provider-core.js');
if(process.env.APPLYONE_REFRESH_ROLE_DETAILS!=='true'||process.env.LOCAL_ONLY!=='true'||!/^postgresql:\/\/postgres@127\.0\.0\.1:55433\/postgres(?:\?.*)?$/.test(process.env.DATABASE_URL||''))throw Error('Explicit dedicated loopback runtime required.');
const p=new PrismaService();
const words=s=>String(s||'').replace(/•/g,' ').split(/\s+/).filter(Boolean);
function orderedSubset(selected,raw){const a=words(selected),b=words(raw);let i=0;for(const token of b)if(token===a[i])i++;return i===a.length;}
(async()=>{
 const sources=await p.jobImportSource.findMany({where:{isActive:true,company:{isActive:true}},select:{id:true,provider:true,boardUrl:true,companyId:true,company:{select:{name:true}}}});
 assert.ok(sources.length>0);const report=[];
 for(const source of sources){
  const before=await p.job.findMany({where:{importSourceId:source.id,status:'ACTIVE'},select:{applyUrl:true,description:true,title:true}});
  const rawByUrl=new Map(),normalizedByUrl=new Map();
  const service=new JobImportService(p,async(provider,boardUrl,companyId)=>{
   const jobs=await fetchBoard(provider,boardUrl,companyId,async(url,opts)=>{
    assert.equal(url,sourceEndpoint(source.provider,source.boardUrl));assert.equal(opts.headers.Authorization,undefined);
    const response=await fetch(url,opts);if(response.ok){const raw=await response.clone().json();const items=provider==='GREENHOUSE'?raw.jobs:raw;for(const row of items){const link=String(row.applyUrl||row.absolute_url||row.hostedUrl||'');rawByUrl.set(link,sourceDescription(provider,row));}}return response;
   });
   for(const job of jobs){assert.ok(rawByUrl.has(job.applyUrl));assert.ok(orderedSubset(job.description,rawByUrl.get(job.applyUrl)), 'Role text must be drawn in source order');normalizedByUrl.set(job.applyUrl,job.description);}return jobs;
  });
  const result=await service.importJobs(source.id,true);
  if(result.status!=='SUCCESS'){report.push({source:source.company.name,status:result.status,reason:result.errorMessage});continue;}
  const after=await p.job.findMany({where:{importSourceId:source.id,status:'ACTIVE'},select:{id:true,applyUrl:true,title:true,description:true,skills:true}});
  const previous=new Map(before.map(j=>[j.applyUrl,j.description||'']));
  let changed=0,available=0,rawTrimmed=0,boilerplateStarts=0;
  for(const row of after){assert.ok(normalizedByUrl.has(row.applyUrl));assert.equal(row.description,normalizedByUrl.get(row.applyUrl));assert.ok(orderedSubset(row.description,rawByUrl.get(row.applyUrl)));if((row.description||'')!==(previous.get(row.applyUrl)||''))changed++;if(row.description){available++;if(row.description.length<rawByUrl.get(row.applyUrl).length)rawTrimmed++;}else assert.deepEqual(row.skills,[]);if(/^WHO ARE WE\?/i.test(row.description||''))boilerplateStarts++;}
  const unique=new Set(after.map(j=>(j.description||'').replace(/\s+/g,' ').trim()).filter(Boolean));
  const sample=source.company.name==='CloudSEK'?after.slice(0,5).map(j=>({title:j.title,link:j.applyUrl,localId:j.id,opening:(j.description||'').split('\n').filter(Boolean).slice(0,1)[0]?.slice(0,120),length:j.description?.length||0})):undefined;
  report.push({source:source.company.name,status:result.status,active:after.length,available,unavailable:after.length-available,unique:unique.size,changed,rawTrimmed,boilerplateStarts,added:result.jobsAdded,closed:result.jobsClosed,samples:sample});
 }
 console.log(JSON.stringify(report,null,2));
 assert.ok(report.every(r=>r.status==='SUCCESS'),'One or more sources did not refresh; existing data was preserved by importer.');
 assert.ok(report.every(r=>r.boilerplateStarts===0),'Generic company title still leads a role description.');
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>p.$disconnect());
