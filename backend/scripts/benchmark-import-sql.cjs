'use strict';
// Build an entirely new in-memory SQL database; no configured DB URL is read, no network ATS calls.
// Usage: cd backend && node scripts/benchmark-import-sql.cjs /path/to/PREVIOUS/source.zip
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path'),Module=require('node:module');
const {performance}=require('node:perf_hooks');
const {PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg');
const {normalize}=require('../src/job-import/provider-core.js');
const previous=process.argv[2];if(!previous)throw Error('Pass the previous source archive explicitly');
const source=execFileSync('unzip',['-p',previous,'ApplyOne/backend/src/job-import/job-import.service.js'],{encoding:'utf8'});
assert.ok(source.includes('owned.find(j=>identity')&&source.includes('tx.job.create({data})'),'Expected prior per-row implementation');
function loadServices(){
 const load=Module._load;
 try{
  Module._load=function(request,...args){if(request==='../database/prisma.service.js')return {PrismaService:class {}};return load.call(this,request,...args);};
  const filename=path.resolve(__dirname,'../src/job-import/benchmark-baseline.cjs');
  const legacy=new Module(filename,module);legacy.filename=filename;legacy.paths=Module._nodeModulePaths(path.dirname(filename));legacy._compile(source,filename);
  return [legacy.exports.JobImportService,require('../src/job-import/job-import.service.js').JobImportService];
 }finally{Module._load=load;}
}
const sql=execFileSync(path.resolve(__dirname,'../node_modules/.bin/prisma'),['migrate','diff','--from-empty','--to-schema',path.resolve(__dirname,'../prisma/schema.prisma'),'--script'],{encoding:'utf8',env:{...process.env,DATABASE_URL:'postgresql://local:local@127.0.0.1:1/postgres'}});
(async()=>{
 const {PGlite}=await import('@electric-sql/pglite');const {PGLiteSocketServer}=await import('@electric-sql/pglite-socket');
 const db=await PGlite.create();await db.exec(sql);
 const server=new PGLiteSocketServer({db,port:0,host:'127.0.0.1',maxConnections:2});await server.start();
 const connectionString='postgresql://local:local@'+server.getServerConn()+'/postgres?connection_limit=1';
 const p=new PrismaClient({adapter:new PrismaPg({connectionString,max:1}),log:[{emit:'event',level:'query'}]});let queries=0;p.$on('query',()=>queries++);
 try{
  const [Old,New]=loadServices();
  const inputRows=200;
  let clock=new Date('2026-01-01T00:00:00Z');
  async function setup(label,Service){
   const company=await p.company.create({data:{name:`Synthetic ${label}`,industry:'Synthetic benchmark'}});
   const slug=`benchmark-${label}`,board=`https://jobs.lever.co/${slug}`;
   const snapshot=normalize('LEVER',Array.from({length:inputRows},(_,i)=>({id:`job-${i}`,text:`Synthetic ${i}`,descriptionPlain:'React JavaScript',hostedUrl:`${board}/job-${i}`})),company.id,board);
   const service=new Service(p,async()=>snapshot,()=>new Date(clock));
   const source=await service.createSource({companyId:company.id,provider:'LEVER',boardUrl:board});
   return {service,source};
  }
  const before=await setup('prior',Old),after=await setup('batch',New);
  async function run(item){const start=performance.now(),startQueries=queries;const result=await item.service.importJobs(item.source.id,false);assert.equal(result.status,'SUCCESS',result.errorMessage);return {ms:+(performance.now()-start).toFixed(2),statements:queries-startQueries,added:result.jobsAdded,updated:result.jobsUpdated,changed:result.jobsChanged,unchanged:result.jobsUnchanged};}
  const firstBefore=await run(before),firstAfter=await run(after);assert.equal(firstBefore.added,inputRows);assert.equal(firstAfter.added,inputRows);
  const unchangedBefore=[],unchangedAfter=[];
  for(let i=0;i<5;i++){
   clock=new Date(clock.getTime()+6*3600000+1000);
   if(i%2){unchangedAfter.push(await run(after));unchangedBefore.push(await run(before));}else{unchangedBefore.push(await run(before));unchangedAfter.push(await run(after));}
  }
  assert.ok(unchangedBefore.every(r=>r.updated===inputRows));assert.ok(unchangedAfter.every(r=>r.unchanged===inputRows&&r.changed===0));
  for(const item of [before,after])assert.equal(await p.job.count({where:{importSourceId:item.source.id,status:'ACTIVE'}}),inputRows);
  const median=(a,k)=>[...a].map(r=>r[k]).sort((x,y)=>x-y)[Math.floor(a.length/2)];
  console.log(JSON.stringify({node:process.version,inputRows,firstBefore,firstAfter,unchangedBefore,unchangedAfter,medianUnchangedBeforeMs:median(unchangedBefore,'ms'),medianUnchangedAfterMs:median(unchangedAfter,'ms'),medianUnchangedBeforeStatements:median(unchangedBefore,'statements'),medianUnchangedAfterStatements:median(unchangedAfter,'statements'),note:'Real ephemeral PGlite/Postgres wire + Prisma in single process, controlled snapshot only, no external network/provider latency.'},null,2));
 }finally{await p.$disconnect();await server.stop();await db.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1});
