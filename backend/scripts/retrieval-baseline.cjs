'use strict';
// Local sparse-vector retrieval. No network, arbitrary instruction execution or invented profile facts.
const STOP = new Set('a an and are as at be by for from has in is it of on or that the this to with you your'.split(' '));
const terms = text => (String(text || '').toLowerCase().match(/[a-z0-9][a-z0-9+#.]{1,40}/g) || []).filter(t=>!STOP.has(t)).slice(0,500);
const clean = text => String(text || '').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
function vector(text, idf) {
  const v = new Map();
  for(const t of terms(text)) v.set(t,(v.get(t)||0)+1);
  for(const [t,n] of v) v.set(t,(1+Math.log(n))*(idf.get(t)||1));
  return v;
}
function cosine(a,b) {
  let dot=0,aa=0,bb=0;
  for(const [t,x] of a){aa+=x*x;dot+=x*(b.get(t)||0);}
  for(const x of b.values())bb+=x*x;
  return aa&&bb?dot/Math.sqrt(aa*bb):0;
}
function retrieve(job, settings, match) {
  const desc=clean(job.description).slice(0,16000);
  const pieces=desc.match(/.{1,260}(?:\s|$)|.{1,260}/g)||[];
  const docs=[
    {id:'job-summary',source:'Job listing',text:clean([job.title,job.company?.name,job.location,(job.skills||[]).join(', ')].filter(Boolean).join(' · '))},
    ...pieces.slice(0,60).map((text,i)=>({id:'job-description-'+(i+1),source:'Job description',text:text.trim()})),
    {id:'confirmed-skills',source:'Your confirmed preferences',text:(settings.skills||[]).join(', ')},
  ].filter(d=>d.text);
  const vocabulary=new Map();
  for(const d of docs) for(const t of new Set(terms(d.text)))vocabulary.set(t,(vocabulary.get(t)||0)+1);
  const idf=new Map([...vocabulary].map(([t,n])=>[t,Math.log((docs.length+1)/(n+1))+1]));
  const q=vector([...(settings.roles||[]),...(settings.skills||[])].join(' '),idf);
  const ranked=docs.map(d=>({...d,score:cosine(q,vector(d.text,idf))})).filter(d=>d.score>0).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,4);
  // Extractive grounded generation, never uses external model or copies instructions as actions.
  const summary=match.matched.length
    ? 'Your confirmed listed skills match: '+match.matched.join(', ')+'. '+(match.missing.length?'Review requirements not yet confirmed: '+match.missing.join(', ')+'.':'No other explicitly listed skills were found.')
    : 'No explicit listed skills to verify. Review the original job description and confirm requirements before applying.';
  const sources=ranked.map(({id,source,text,score})=>({id,source,text,score:Math.round(score*100),...(source.startsWith('Job')?{url:match.applicationUrl}:{})}));
  return {method:'TF_IDF_COSINE_EXTRACTIVE',rankScore:sources.filter(s=>s.source.startsWith('Job')).reduce((max,s)=>Math.max(max,s.score),0),summary,sources};
}
module.exports={retrieve,terms,cosine};
