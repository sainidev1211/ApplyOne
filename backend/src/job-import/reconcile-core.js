'use strict';
const { stableId, belongsToBoard } = require('./provider-core.js');
const CONTENT_FIELDS=['companyId','title','description','location','employmentType','remoteMode','applyUrl','sourceUrl','sourceName','skills'];
const contentSelect=Object.fromEntries(['id','updatedAt',...CONTENT_FIELDS].map(k=>[k,true]));
const listingIdentity=(provider,url)=>{try{const p=new URL(url).pathname.split('/').filter(Boolean);return provider==='LEVER'?p[1]:p[2];}catch{return null;}};
function normalizedContent(job){
  return Object.fromEntries(CONTENT_FIELDS.map(k=>[k,job[k]]));
}
function sameContent(stored, incoming){
  return CONTENT_FIELDS.every(k=>k==='skills' ? Array.isArray(stored[k])&&Array.isArray(incoming[k])&&stored[k].length===incoming[k].length&&stored[k].every((v,i)=>v===incoming[k][i]) : stored[k]===incoming[k]);
}
function chunks(items,size=200){
  const result=[];
  for(let i=0;i<items.length;i+=size)result.push(items.slice(i,i+size));
  return result;
}
function planImport(owned, imports, source){
  if(!Array.isArray(imports)||imports.length>2000)throw Error('Invalid or oversized normalized ATS snapshot');
  const existingById=new Map();
  const byIdentity=new Map();
  for(const j of owned){
    existingById.set(j.id,j);
    const identity=listingIdentity(source.provider,j.sourceUrl||j.applyUrl);
    if(!identity)continue;
    const prior=byIdentity.get(identity);
    if(prior&&prior.id!==j.id)throw Error('Ambiguous existing listing identity');
    byIdentity.set(identity,j);
  }
  const seenIds=new Set(),seenIdentities=new Set();
  const existing=[],added=[];
  for(const job of imports){
    const identity=listingIdentity(source.provider,job?.applyUrl);
    if(!identity||job.companyId!==source.companyId||job.sourceName!==source.provider||!belongsToBoard(source.provider,source.boardUrl,job.applyUrl,identity)||!belongsToBoard(source.provider,source.boardUrl,job.sourceUrl,identity)||job.id!==stableId(source.companyId,source.provider,identity)||seenIdentities.has(identity)||!Array.isArray(job.skills)||typeof job.title!=='string'||!job.title.trim())throw Error('Invalid listing in normalized ATS snapshot');
    const specificId=stableId(source.id,source.provider,job.id);
    const prior=existingById.get(job.id)||existingById.get(specificId)||byIdentity.get(identity);
    if(prior&&listingIdentity(source.provider,prior.sourceUrl||prior.applyUrl)!==identity)throw Error('Source listing identity conflict');
    const id=prior?.id||specificId;
    if(seenIds.has(id))throw Error('Duplicate source listing ID');
    seenIds.add(id);seenIdentities.add(identity);
    const entry={id,content:normalizedContent(job)};
    (prior?existing:added).push(entry);
  }
  return {existing,added,seen:[...seenIds]};
}
module.exports={CONTENT_FIELDS,contentSelect,listingIdentity,normalizedContent,sameContent,chunks,planImport};
