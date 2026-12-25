'use strict';
// Isolated real SQL company records, Mongo alias CAS registry and quota ledger.
// No provider calls, real company/user data, or external submissions.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const mongoose=require('mongoose'),{PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg');
const {CompanyIdentityRegistry}=require('../src/agent/company-identity.js'),{AutomationLedger}=require('../src/agent/automation-ledger.js');
const mongo=process.env.WORKFLOW_TEST_MONGO_URI,sql=process.env.DATABASE_URL;
if(process.env.APPLYONE_CONTROLLED_WORKFLOW_TEST!=='true'||mongo!=='mongodb://127.0.0.1:27018'||sql!=='postgresql://postgres@127.0.0.1:55432/postgres?connection_limit=1')throw Error('Dedicated fixture databases on loopback required.');
const p=new PrismaClient({adapter:new PrismaPg({connectionString:sql,max:1})});
(async()=>{
 const cn=await mongoose.createConnection(mongo+'/applyone_alias_'+randomUUID().replaceAll('-','')).asPromise();const companies=[];
 try{
  for(const name of ['Fixture alias branch','Fixture canonical employer','Fixture unrelated employer','Fixture blocked legacy employer'])companies.push(await p.company.create({data:{name:name+' '+randomUUID().slice(0,8),industry:'Fixture'}}));
  const [alias,canonical,other,legacy]=companies,ledger=new AutomationLedger(cn);await ledger.init();
  const registry=new CompanyIdentityRegistry(cn,p);
  const base={dailyLimit:5,monthlyLimit:60,timezone:'Asia/Kolkata'};
  const old=await ledger.reserve({...base,userId:'legacy-user',companyId:legacy.id,companyName:legacy.name,jobId:'legacy-job'});assert.ok(old.ok);
  assert.ok((await ledger.transition({userId:'legacy-user',reservationId:old.reservationId,state:'DISPATCHING'})).ok);
  assert.ok((await ledger.transition({userId:'legacy-user',reservationId:old.reservationId,state:'UNCERTAIN',reason:'Controlled fixture'})).ok);
  const register=(a,b)=>registry.register({aliasCompanyId:a.id,canonicalCompanyId:b.id,actorId:'fixture-admin',reason:'Explicit controlled alias evidence',confirmed:true});
  await assert.rejects(register(legacy,other),/history/);
  assert.equal((await register(alias,canonical)).ok,true);
  const a=await registry.resolve(alias.id,alias.name),b=await registry.resolve(canonical.id,canonical.name);
  assert.equal(a.companyId,b.companyId);assert.equal(a.companyId,canonical.id);
  const first=await ledger.reserve({...base,userId:'candidate-1',companyId:a.companyId,companyName:a.companyName,jobId:'role-A'});assert.ok(first.ok);
  assert.ok((await ledger.transition({userId:'candidate-1',reservationId:first.reservationId,state:'DISPATCHING'})).ok);
  assert.ok((await ledger.transition({userId:'candidate-1',reservationId:first.reservationId,state:'VERIFIED_SUBMITTED',receipt:'controlled-fixture-receipt'})).ok);
  const duplicate=await ledger.reserve({...base,userId:'candidate-1',companyId:b.companyId,companyName:b.companyName,jobId:'role-B'});assert.equal(duplicate.reason,'DUPLICATE_COMPANY_OR_JOB');
  const second=await ledger.reserve({...base,userId:'candidate-2',companyId:b.companyId,companyName:b.companyName,jobId:'role-B'});assert.ok(second.ok);
  const history=registry.canonicalizeManualTasks([{company:alias.name,state:'USER_REPORTED'}],b);
  const manualDuplicate=await ledger.reserve({...base,userId:'candidate-3',companyId:b.companyId,companyName:b.companyName,jobId:'role-C',manualTasks:history});assert.equal(manualDuplicate.reason,'EXISTING_APPLICATION');
  // Fresh object simulates independent registry service; persisted seal holds.
  const restarted=new CompanyIdentityRegistry(cn,p);assert.equal((await restarted.list()).sealed,true);await assert.rejects(register(other,canonical),/sealed/);
  assert.equal((await restarted.resolve(alias.id,alias.name)).companyId,canonical.id);
  console.log('PASS actual Mongo + SQL: explicit alias company ID and canonical ID share per-user reservation identity; verified history blocks alias duplicate, separate user can reserve, historical manual alias blocks duplicate, uncertain legacy mapping rejected, persistent seal rejects post-use mapping. No real submission.');
 }finally{await cn.dropDatabase();await cn.close();for(const c of companies)await p.company.delete({where:{id:c.id}});await p.$disconnect();}
})().catch(e=>{console.error(e.stack||e.message);process.exitCode=1;});
