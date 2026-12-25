'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {CompanyIdentityRegistry,REGISTRY_ID}=require('../../src/agent/company-identity.js');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333',D='44444444-4444-4444-8444-444444444444';
function fixture(){
 const companies=[{id:A,name:'Acme India Ltd',isActive:true},{id:B,name:'Acme Global',isActive:true},{id:C,name:'Another Company',isActive:true},{id:D,name:'Acme Labs',isActive:true}];
 let doc,ledger=[],claims=[],lookupBarrier;
 const copy=v=>v==null?v:structuredClone(v);
 const registry={
  async findOne(){return copy(doc)},
  async updateOne(filter,update,opts){
   if(!doc){if(!opts?.upsert)return {modifiedCount:0};doc=copy(update.$setOnInsert);return {modifiedCount:0,upsertedCount:1};}
   if(filter.sealed!==undefined&&doc.sealed!==filter.sealed||filter.revision!==undefined&&doc.revision!==filter.revision)return {modifiedCount:0};
   if(update.$set)Object.assign(doc,copy(update.$set));if(update.$inc?.revision)doc.revision+=update.$inc.revision;if(update.$push?.mappings)doc.mappings.push(copy(update.$push.mappings));
   return {modifiedCount:1};
  }
 };
 const connection={collection:name=>{
  if(name==='application_company_identity_registry')return registry;
  if(name==='application_automation_ledgers')return {findOne:async q=>{if(lookupBarrier)await lookupBarrier;const f=q.reservations.$elemMatch;return ledger.find(r=>f.state.$in.includes(r.state)&&(f.$or[0].companyId.$in.includes(r.companyId)||f.$or[1].companyName.$in.includes(r.companyName)))||null;}};
  if(name==='application_automation_reservations')return {findOne:async q=>claims.find(r=>r.blocking===q.blocking&&q.companyKey.$in.includes(r.companyKey))||null};
  throw Error('Unexpected collection');
 }};
 const prisma={company:{findUnique:async q=>copy(companies.find(x=>x.id===q.where.id)),findMany:async q=>copy(companies.filter(x=>q.where.id.in.includes(x.id)))}};
 const service=new CompanyIdentityRegistry(connection,prisma);
 const reg=(aliasCompanyId,canonicalCompanyId,more={})=>service.register({aliasCompanyId,canonicalCompanyId,actorId:'admin',reason:'Verified same hiring employer',confirmed:true,...more});
 return{service,reg,companies,ledger,claims,setLookupBarrier:v=>{lookupBarrier=v;},connection};
}
test('explicit mapping validates actual SQL companies; resolves canonical IDs and historical/current names, then seals',async()=>{
 const f=fixture();await assert.rejects(f.reg(A,B,{confirmed:false}),/explicit/);await assert.rejects(f.reg(A,A),/distinct/);await assert.rejects(f.reg(A,'bad-id'),/distinct/);
 assert.equal((await f.reg(A,B)).ok,true);assert.equal((await f.reg(A,B)).unchanged,true);assert.equal((await f.reg(D,B)).ok,true);
 await assert.rejects(f.reg(C,A),/chains or cycles/);await assert.rejects(f.reg(B,C),/chains or cycles/);await assert.rejects(f.reg(A,C),/different canonical/);
 f.companies.find(x=>x.id===B).name='Acme International';const result=await f.service.resolve(A,'Acme India Ltd');
 assert.equal(result.companyId,B);assert.equal(result.companyName,'Acme International');assert.deepEqual(new Set(result.equivalentCompanyIds),new Set([A,B,D]));
 assert.ok(result.equivalentNormalizedNames.includes('acme global'));assert.ok(result.equivalentNormalizedNames.includes('acme international'));
 assert.equal((await f.service.resolve(B,'Acme International')).companyId,B);
 const mapped=f.service.canonicalizeManualTasks([{company:'Acme Global',state:'USER_REPORTED'},{companyId:D,company:'Old Alias',state:'VERIFIED_SUBMITTED'},{company:C,companyId:C}],result);
 assert.equal(mapped[0].companyId,B);assert.equal(mapped[0].companyName,'Acme International');assert.equal(mapped[1].companyId,B);assert.equal(mapped[2].companyId,C);
 assert.equal((await f.service.list()).sealed,true);await assert.rejects(f.reg(C,B),/sealed/);
 f.companies.find(x=>x.id===B).isActive=false;await assert.rejects(f.service.resolve(A,'Acme India Ltd'),/missing or inactive/);
});
test('legacy verified/uncertain ledger records and blocking index claims prevent new merge; terminal cancellation does not',async()=>{
 const f=fixture();f.ledger.push({companyId:A,state:'CANCELLED'});f.ledger.push({companyId:C,companyName:'acme global',state:'UNCERTAIN'});await assert.rejects(f.reg(A,B),/history/);f.ledger.pop();
 f.claims.push({companyKey:'id:'+B,blocking:true});await assert.rejects(f.reg(A,B),/history/);f.claims[0].blocking=false;
 assert.equal((await f.reg(A,B)).ok,true);
});
test('reservation resolver seals atomically: concurrent mapping suspended before CAS is rejected',async()=>{
 const f=fixture();let release;f.setLookupBarrier(new Promise(r=>release=r));const pending=f.reg(A,B);await new Promise(r=>setImmediate(r));
 assert.equal((await f.service.resolve(A,'Acme India Ltd')).companyId,A);release();await assert.rejects(pending,/sealed/);
 assert.equal((await f.service.list()).mappings.length,0);
});
test('unmapped companies with same domain do not merge and malformed IDs/names fail closed',async()=>{
 const f=fixture();assert.equal((await f.service.resolve(C,'Another Company')).companyId,C);assert.equal((await f.service.resolve(D,'Acme Labs')).companyId,D);await assert.rejects(f.service.resolve('', 'Acme'),/Verified SQL/);
});
test('admin-only API ignores client actor and requires JWT role ADMIN',async()=>{
 const {CompanyIdentityController}=require('../../dist/src/agent/company-identity.module.js');const calls=[];
 const controller=new CompanyIdentityController({list:async()=>({sealed:false}),register:async args=>{calls.push(args);return {ok:true}}});
 await assert.rejects(controller.list({user:{id:'user',role:'USER'}}),e=>e.status===403);await assert.rejects(controller.register({user:{id:'user',role:'USER'}},{}),e=>e.status===403);
 await controller.register({user:{id:'verified-admin',role:'ADMIN'}},{aliasCompanyId:A,canonicalCompanyId:B,confirmed:true,reason:'verified',actorId:'spoof'});assert.equal(calls[0].actorId,'verified-admin');
});
