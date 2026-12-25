'use strict';
// Local sparse-vector retrieval. No network, arbitrary instruction execution or invented profile facts.
// Cache only public listing corpus/token counts. Personal preferences are computed per request and discarded.
const { createHash } = require('node:crypto');
const {plainDescription}=require('../job-import/plain-description.js');
const {listSkills}=require('../job-import/provider-core.js');
const STOP = new Set('a an and are as at be by for from has in is it of on or that the this to with you your'.split(' '));
const terms = text => (String(text || '').toLowerCase().match(/[a-z0-9][a-z0-9+#.]{1,40}/g) || []).filter(t=>!STOP.has(t)).slice(0,500);
const clean = text => String(text || '').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
function counts(text) {
  const v = new Map();
  for(const t of terms(text)) v.set(t,(v.get(t)||0)+1);
  return v;
}
function vector(v, idf) {
  const weighted=new Map();
  for(const [t,n] of v) weighted.set(t,(1+Math.log(n))*(idf.get(t)||1));
  return weighted;
}
function cosine(a,b) {
  let dot=0,aa=0,bb=0;
  for(const [t,x] of a){aa+=x*x;dot+=x*(b.get(t)||0);}
  for(const x of b.values())bb+=x*x;
  return aa&&bb?dot/Math.sqrt(aa*bb):0;
}
function publicFields(job) {
  return [String(job.description||''),[job.title,job.company?.name,job.location,listSkills(plainDescription(job.description||'')).join(', ')].filter(Boolean).join(' · ')];
}
function fingerprint(fields) {
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}
function publicCorpus(fields) {
  const desc=clean(plainDescription(fields[0])).slice(0,16000);
  const pieces=desc.match(/.{1,260}(?:\s|$)|.{1,260}/g)||[];
  const docs=[
    {id:'job-summary',source:'Job listing',text:clean(fields[1])},
    ...pieces.slice(0,60).map((text,i)=>({id:'job-description-'+(i+1),source:'Job description',text:text.trim()})),
  ].filter(d=>d.text).map(d=>({...d, counts:counts(d.text)}));
  const df=new Map();
  for(const d of docs) for(const t of d.counts.keys())df.set(t,(df.get(t)||0)+1);
  return {docs,df};
}
// Fixed defaults bound both retained public evidence and lifetime; optional smaller bounds for reproducible tests.
function createRetriever({maxEntries=128,ttlMs=600000,clock=Date.now}={}) {
  if(!Number.isInteger(maxEntries)||maxEntries<0||maxEntries>128)throw new RangeError('Invalid retrieval cache capacity');
  if(!Number.isFinite(ttlMs)||ttlMs<0||ttlMs>600000)throw new RangeError('Invalid retrieval cache TTL');
  const cache=new Map();
  const stats={hits:0,misses:0,evictions:0,expirations:0};
  function getCorpus(job) {
    const fields=publicFields(job), key=fingerprint(fields), now=clock(), cached=cache.get(key);
    if(cached&&cached.expiresAt>now){
      stats.hits++;
      cache.delete(key);
      cache.set(key,cached); // LRU, not sliding TTL
      return cached.corpus;
    }
    if(cached){cache.delete(key);stats.expirations++;}
    stats.misses++;
    const corpus=publicCorpus(fields);
    if(maxEntries&&ttlMs){
      if(cache.size>=maxEntries){cache.delete(cache.keys().next().value);stats.evictions++;}
      cache.set(key,{corpus,expiresAt:now+ttlMs});
    }
    return corpus;
  }
  function retrieve(job, settings, match) {
    const {docs,df}=getCorpus(job);
    // Confirmed-skills evidence affects this invocation's IDF; never mutate the public corpus.
    const skillText=(settings.skills||[]).join(', ');
    const skillDoc=skillText?{id:'confirmed-skills',source:'Your confirmed preferences',text:skillText,counts:counts(skillText)}:null;
    const allDocs=skillDoc?[...docs,skillDoc]:docs;
    const idfValues=new Map();
    const idf={get(t){
      if(idfValues.has(t))return idfValues.get(t);
      const freq=(df.get(t)||0)+(skillDoc?.counts.has(t)?1:0);
      const weight=freq?Math.log((allDocs.length+1)/(freq+1))+1:1;
      idfValues.set(t,weight);
      return weight;
    }};
    const q=vector(counts([...(settings.roles||[]),...(settings.skills||[])].join(' ')),idf);
    const ranked=allDocs.map(d=>({...d,score:cosine(q,vector(d.counts,idf))})).filter(d=>d.score>0).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,4);
    // Extractive grounded generation, never uses external model or copies instructions as actions.
    const summary=match.matched.length
      ? 'Your confirmed listed skills match: '+match.matched.join(', ')+'. '+(match.missing.length?'Employer text mentions terms not yet confirmed in your preferences: '+match.missing.join(', ')+'.':'No other recognized skill mentions were found.')
      : 'No recognized skill mentions to compare. Review the original job description and confirm requirements before applying.';
    const sources=ranked.map(({id,source,text,score})=>({id,source,text,score:Math.round(score*100),...(source.startsWith('Job')?{url:match.applicationUrl}:{})}));
    return {method:'TF_IDF_COSINE_EXTRACTIVE',rankScore:sources.filter(s=>s.source.startsWith('Job')).reduce((max,s)=>Math.max(max,s.score),0),summary,sources};
  }
  return {retrieve,stats:()=>({...stats,size:cache.size,maxEntries,ttlMs})};
}
const defaultRetriever=createRetriever();
module.exports={retrieve:defaultRetriever.retrieve,terms,cosine,createRetriever,getCacheStats:defaultRetriever.stats};
