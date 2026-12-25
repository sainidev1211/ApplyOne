'use strict';
// Real independent Node process. No Nest HTTP server, no browser, no frontend.
// Reuses the existing data stores, queues and authorized employer adapters.
require('reflect-metadata');
const mongoose=require('mongoose');
const {PrismaService}=require('./database/prisma.service.js');
const {DriveArchiveService}=require('./drive-archive/drive-archive.module.js');
const {AgentService}=require('./agent/agent.module.js');
const {JobImportService}=require('./job-import/job-import.service.js');
const {OperationalSheetsService}=require('./operational-sheets/operational-sheets.module.js');
const {HeadlessWorker}=require('./agent/headless-worker.js');
function pause(ms){let id;let wake;const promise=new Promise(r=>{wake=r;id=setTimeout(r,ms)});return {promise,cancel:()=>{clearTimeout(id);wake();}};}
async function main(argv=process.argv.slice(2)){
 if(argv.some(x=>!['--once','--status','--health'].includes(x))||argv.length>1)throw Error('Invalid worker argument.');
 if(!process.env.MONGODB_URI||!process.env.DATABASE_URL)throw Error('Required database configuration is missing.');
 const cn=await mongoose.createConnection(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000}).asPromise();
 let prisma,worker,stop=false,sleep=null;
 const shutdown=()=>{stop=true;worker?.requestStop();sleep?.cancel();};
 process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
 try{
  if(argv.includes('--status')||argv.includes('--health')){
   const w=new HeadlessWorker(cn,{}),state=await w.status();console.log(JSON.stringify(state));
   if(argv.includes('--health')){
    const interval=Number(process.env.APPLYONE_WORKER_INTERVAL_MS||60000);
    const last=state.heartbeatAt&&new Date(state.heartbeatAt).getTime();
    if(!last||!Number.isFinite(last)||Date.now()-last>Math.max(180000,2*interval+120000)||['EXPIRED','NOT_STARTED','STOPPED','LEASE_LOST'].includes(state.state))process.exitCode=1;
   }
   return;
  }
  prisma=new PrismaService();await prisma.$connect();
  const archive=new DriveArchiveService(cn),agent=new AgentService(cn,prisma,archive),imports=new JobImportService(prisma),sheets=new OperationalSheetsService(cn,prisma);
  await archive.onModuleInit();await agent.onModuleInit();await sheets.onModuleInit();
  worker=new HeadlessWorker(cn,{imports,agent,sheets});
  if(stop)return;
  const once=argv.includes('--once'),interval=Number(process.env.APPLYONE_WORKER_INTERVAL_MS||60000);
  if(!Number.isInteger(interval)||interval<10000||interval>300000)throw Error('Worker interval must be 10–300 seconds.');
  console.log(JSON.stringify({event:'worker_started',mode:process.env.AGENT_ALLOW_LIVE_SUBMISSIONS==='true'&&process.env.AGENT_ALLOW_BACKGROUND_SUBMISSIONS==='true'?'AUTHORIZED_ONLY':'DRY_RUN',intervalMs:interval}));
  do{
   const start=Date.now();let result;
   try{result=await worker.cycle();}catch{result={state:'STORE_UNAVAILABLE'};}
   console.log(JSON.stringify({event:'cycle_finished',state:result.state,...(result.failedPhases!==undefined?{failedPhases:result.failedPhases}:{})}));
   if(once){if(!['COMPLETED','PARTIAL'].includes(result.state))process.exitCode=1;break;}
   if(stop)break;sleep=pause(Math.max(1000,interval-(Date.now()-start)));await sleep.promise;sleep=null;
  }while(!stop);
 }finally{
  process.removeListener('SIGTERM',shutdown);process.removeListener('SIGINT',shutdown);
  if(prisma)await prisma.$disconnect().catch(()=>{});await cn.close().catch(()=>{});
 }
}
if(require.main===module)main().catch(()=>{console.error('ApplyOne independent worker failed to initialize. Verify its private database configuration and permissions.');process.exitCode=1;});
module.exports={main};
