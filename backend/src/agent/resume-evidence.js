'use strict';
// PDF content stays on the backend. Untrusted resume text cannot authorize a send
// or become a confirmed qualification. Only bounded section/skill evidence is returned.
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {bufferOf}=require('../drive-archive/archive-core.js');
const {listSkills}=require('../job-import/provider-core.js');
function extractEvidence(text){
 const lines=String(text||'').slice(0,100000).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const section=regex=>{
  const at=lines.findIndex(s=>regex.test(s));if(at<0)return [];
  return lines.slice(at+1,at+4).filter(s=>! /^(education|work experience|experience|skills|projects|certifications|summary)\s*:?$/i.test(s)).map(s=>s.slice(0,200));
 };
 return {status:lines.length?'EXTRACTED_FOR_REVIEW':'NO_TEXT',skills:listSkills(lines.join(' ')).slice(0,40),education:section(/^(education|academic background|qualifications)\s*:?$/i),experience:section(/^(experience|work experience|professional experience|employment history)\s*:?$/i)};
}
async function worker(){
 let parser;
 try{
  const {PDFParse}=require('pdf-parse');parser=new PDFParse({data:Buffer.from(workerData.bytes)});
  const result=await parser.getText();parentPort.postMessage(extractEvidence(result.text));
 }catch{parentPort.postMessage({status:'REVIEW_REQUIRED',skills:[],education:[],experience:[]});}
 finally{if(parser)await parser.destroy().catch(()=>{});}
}
if(!isMainThread)worker();
function readResumeEvidence(resume,{timeoutMs=5000}={}){
 const bytes=bufferOf(resume?.fileData),fallback={status:'REVIEW_REQUIRED',skills:[],education:[],experience:[]};
 if(!bytes?.length||bytes.length>10*1024*1024||resume.mimeType!=='application/pdf'||!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))return Promise.resolve(fallback);
 return new Promise(resolve=>{
  let done=false,timer;const w=new Worker(__filename,{workerData:{bytes}});
  const finish=result=>{if(done)return;done=true;clearTimeout(timer);void w.terminate();resolve(result);};
  timer=setTimeout(()=>finish(fallback),Math.min(10000,Math.max(100,timeoutMs)));
  w.once('message',finish);w.once('error',()=>finish(fallback));w.once('exit',()=>finish(fallback));
 });
}
module.exports={extractEvidence,readResumeEvidence};
