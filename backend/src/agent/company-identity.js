'use strict';
// Explicit employer identity configuration. The document is deliberately immutable
// after the first reservation resolution: mapping edits cannot race a dispatch.
// Deploy/migration must pause/drain all previous-version submission workers first.
const REGISTRY_ID='canonical-company-registry';
const BLOCKING=['RESERVED','DISPATCHING','VERIFIED_SUBMITTED','UNCERTAIN','SUBMITTING','USER_REPORTED'];
const MAX_ALIASES=1000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const normalize=v=>String(v??'').trim().toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim().slice(0,250);
const validString=(v,n=250)=>typeof v==='string'&&v.trim()&&v.trim().length<=n;
function validDocument(doc){
 if(!doc||doc._id!==REGISTRY_ID||typeof doc.sealed!=='boolean'||!Number.isSafeInteger(doc.revision)||doc.revision<0||!Array.isArray(doc.mappings)||doc.mappings.length>MAX_ALIASES)throw Error('Company identity registry unavailable or malformed.');
 const aliases=new Set(),canonicals=new Set();
 for(const m of doc.mappings){
  if(!UUID.test(m.aliasCompanyId)||!UUID.test(m.canonicalCompanyId)||m.aliasCompanyId===m.canonicalCompanyId||!normalize(m.aliasName)||!normalize(m.canonicalName)||aliases.has(m.aliasCompanyId))throw Error('Company identity registry contains conflicting mappings.');
  aliases.add(m.aliasCompanyId);canonicals.add(m.canonicalCompanyId);
 }
 if([...aliases].some(id=>canonicals.has(id)))throw Error('Company identity registry contains a chain or cycle.');
 return doc;
}
class CompanyIdentityRegistry{
 constructor(connection,prisma){
  this.registry=connection.collection('application_company_identity_registry');
  this.ledger=connection.collection('application_automation_ledgers');
  this.claims=connection.collection('application_automation_reservations');
  this.prisma=prisma;
 }
 async ensure(){
  try{await this.registry.updateOne({_id:REGISTRY_ID},{$setOnInsert:{_id:REGISTRY_ID,sealed:false,revision:0,mappings:[],createdAt:new Date()}},{upsert:true});}catch(e){if(e.code!==11000)throw e;}
 }
 async read(){await this.ensure();return validDocument(await this.registry.findOne({_id:REGISTRY_ID}));}
 async list(){const doc=await this.read();return {sealed:doc.sealed,revision:doc.revision,mappings:doc.mappings};}
 async register({aliasCompanyId,canonicalCompanyId,confirmed,reason,actorId}={}){
  if(confirmed!==true||!validString(actorId,250)||!validString(reason,500)||!UUID.test(aliasCompanyId)||!UUID.test(canonicalCompanyId)||aliasCompanyId===canonicalCompanyId)throw Error('An explicit confirmed mapping between two distinct existing company IDs, with an audit reason, is required.');
  // Both IDs must be authoritative active SQL company records, never domain guesses.
  const [alias,canonical]=await Promise.all([aliasCompanyId,canonicalCompanyId].map(id=>this.prisma.company.findUnique({where:{id},select:{id:true,name:true,isActive:true}})));
  if(!alias?.isActive||!canonical?.isActive||alias.id!==aliasCompanyId||canonical.id!==canonicalCompanyId||!normalize(alias.name)||!normalize(canonical.name))throw Error('Both company IDs must identify active SQL company records.');
  for(let attempt=0;attempt<8;attempt++){
   const doc=await this.read(),existing=doc.mappings.find(m=>m.aliasCompanyId===aliasCompanyId);
   if(existing){if(existing.canonicalCompanyId===canonicalCompanyId)return {ok:true,unchanged:true,mapping:existing,sealed:doc.sealed};throw Error('Alias already maps to a different canonical company.');}
   if(doc.sealed)throw Error('Company identity configuration is sealed after first reservation resolution. Pause/drain and perform an audited migration to change it.');
   if(doc.mappings.length>=MAX_ALIASES)throw Error('Company identity registry capacity reached.');
   // A canonical can never itself become an alias. Reject both chains and cycles.
   if(doc.mappings.some(m=>m.canonicalCompanyId===aliasCompanyId||m.aliasCompanyId===canonicalCompanyId))throw Error('Alias mappings cannot form chains or cycles.');
   const ids=[aliasCompanyId,canonicalCompanyId],names=[...new Set([normalize(alias.name),normalize(canonical.name)])];
   const [oldLedger,oldClaim]=await Promise.all([
    this.ledger.findOne({reservations:{$elemMatch:{state:{$in:BLOCKING},$or:[{companyId:{$in:ids}},{companyName:{$in:names}}]}}},{projection:{_id:1}}),
    this.claims.findOne({blocking:true,companyKey:{$in:[...ids.map(id=>'id:'+id),...names.map(n=>'name:'+n)]}},{projection:{_id:1}})
   ]);
   if(oldLedger||oldClaim)throw Error('Existing blocking, verified or uncertain company history prevents this alias mapping.');
   const mapping={aliasCompanyId,canonicalCompanyId,aliasName:alias.name,canonicalName:canonical.name,actorId:actorId.trim(),reason:reason.trim(),createdAt:new Date()};
   const updated=await this.registry.updateOne({_id:REGISTRY_ID,sealed:false,revision:doc.revision},{$push:{mappings:mapping},$inc:{revision:1}});
   if(updated.modifiedCount)return {ok:true,mapping,sealed:false};
  }
  throw Error('Company identity configuration changed concurrently; retry safely.');
 }
 async resolve(companyId,companyName){
  if(!validString(companyId,100)||!normalize(companyName))throw Error('Verified SQL company identity required.');
  await this.ensure();
  // seal/update and register CAS contend on the same single document. A mapping
  // wins before seal or is rejected; no in-flight resolver sees a mutable map.
  await this.registry.updateOne({_id:REGISTRY_ID,sealed:false},{$set:{sealed:true,sealedAt:new Date()},$inc:{revision:1}});
  const doc=validDocument(await this.registry.findOne({_id:REGISTRY_ID}));
  if(!doc.sealed)throw Error('Company identity registry is not sealed.');
  const alias=doc.mappings.find(m=>m.aliasCompanyId===companyId),canonicalId=alias?.canonicalCompanyId||companyId;
  const cluster=doc.mappings.filter(m=>m.canonicalCompanyId===canonicalId),equivalentCompanyIds=[...new Set([companyId,canonicalId,...cluster.map(m=>m.aliasCompanyId)])];
  // Capture current names of explicitly mapped members as well as historical
  // registered names. A real SQL rename must not reopen old manual history.
  let current=[],canonicalName=alias?.canonicalName||companyName;
  if(cluster.length){
   current=await this.prisma.company.findMany({where:{id:{in:equivalentCompanyIds}},select:{id:true,name:true,isActive:true}});
   const canonical=current.find(x=>x.id===canonicalId);
   if(!canonical?.isActive||!normalize(canonical.name))throw Error('Canonical SQL company is missing or inactive.');
   canonicalName=canonical.name;
  }
  return {companyId:canonicalId,companyName:canonicalName,equivalentCompanyIds,equivalentNormalizedNames:[...new Set([companyName,canonicalName,...current.map(x=>x.name),...cluster.flatMap(m=>[m.aliasName,m.canonicalName])].map(normalize).filter(Boolean))]};
 }
 canonicalizeManualTasks(tasks,identity){
  if(!Array.isArray(tasks)||!identity||!Array.isArray(identity.equivalentCompanyIds)||!Array.isArray(identity.equivalentNormalizedNames))throw Error('Invalid company history.');
  // Existing user-reported entries often only have a company name. Map only
  // exact normalized names and known IDs to the explicit canonical group.
  return tasks.map(t=>{
   if(!t||typeof t!=='object')return t;
   const id=t.companyId||t.company?.id,name=normalize(t.companyName||t.company?.name||t.company);
   return (id&&identity.equivalentCompanyIds.includes(id))||(name&&identity.equivalentNormalizedNames.includes(name))?{...t,companyId:identity.companyId,companyName:identity.companyName}:t;
  });
 }
}
module.exports={CompanyIdentityRegistry,normalize,REGISTRY_ID};
