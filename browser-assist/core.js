/* No network, persistence, scraping beyond form controls, or submission. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ApplyOneFormAssist=api;})(globalThis,function(){
'use strict';
const KEYS=['firstName','lastName','fullName','email','phone'];
const DISPLAY={firstName:'First name',lastName:'Last name',fullName:'Full name',email:'Email address',phone:'Phone number'};
const IDENTITIES={firstName:['firstname','givenname','jobapplicationfirstname','applicationfirstname'],lastName:['lastname','familyname','surname','jobapplicationlastname','applicationlastname'],fullName:['name','fullname','candidatefullname','applicantname','jobapplicationname'],email:['email','emailaddress','candidateemail','jobapplicationemail','applicationemail'],phone:['phone','phonenumber','telephone','mobile','mobilenumber','candidatephone','jobapplicationphone','applicationphone']};
const LABELS={firstName:['firstname','givenname'],lastName:['lastname','familyname','surname'],fullName:['name','fullname','candidatename','applicantname','firstandlastname'],email:['email','emailaddress'],phone:['phone','phonenumber','mobilephone','mobilenumber','telephone','telephonenumber']};
const restricted=/captcha|recaptcha|hcaptcha|turnstile|robot|password|otp|verification|security.?code|login|sign.?in|assessment|test.?question|answer|salary|compensation|pay|citizen|visa|sponsor|consent|agree|signature|gender|racial|race|ethnic|disab|veteran|social.?security|passport|aadhaar|bank|card|birth|nationality|medical|reference/i;
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function assert(v,msg){if(!v)throw Error(msg);}
function canonical(raw){
  let u;try{u=new URL(raw)}catch{throw Error('Invalid job URL.')}
  assert(!u.username&&!u.password,'Invalid job URL credentials.');
  if(u.protocol==='http:'&&u.hostname==='127.0.0.1'&&u.port==='4177'&&u.pathname==='/fixture.html')return {provider:'FIXTURE',key:'http://127.0.0.1:4177/fixture.html'};
  assert(u.protocol==='https:'&&!u.port,'Only supported HTTPS listings allowed.');
  const p=u.pathname.split('/').filter(Boolean);
  if(u.hostname==='jobs.lever.co'&&(p.length===2||(p.length===3&&p[2]==='apply'))&&/^[a-z0-9_-]+$/i.test(p[0])&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p[1]))return {provider:'LEVER',key:'https://jobs.lever.co/'+p[0].toLowerCase()+'/'+p[1].toLowerCase()};
  if(['job-boards.greenhouse.io','boards.greenhouse.io'].includes(u.hostname)&&p.length===3&&p[1]==='jobs'&&/^[a-z0-9_-]+$/i.test(p[0])&&/^\d+$/.test(p[2]))return {provider:'GREENHOUSE',key:'https://job-boards.greenhouse.io/'+p[0].toLowerCase()+'/jobs/'+p[2]};
  throw Error('Not a supported individual employer posting.');
}
function validated(input,now=Date.now()){
  assert(input&&Object.getPrototypeOf(input)===Object.prototype,'Invalid export.');
  assert(Object.keys(input).every(k=>['version','jobUrl','provider','profile','expiresAt','resume'].includes(k)),'Export contains unsupported fields.');
  assert(input.version===1,'Unsupported export version.');
  assert(typeof input.jobUrl==='string'&&input.jobUrl.length<1000,'Invalid posting link.');
  const job=canonical(input.jobUrl);assert(input.provider===undefined||input.provider===job.provider,'Provider does not match posting.');
  const expires=Date.parse(input.expiresAt);assert(typeof input.expiresAt==='string'&&Number.isFinite(expires)&&expires>now&&expires<=now+615000,'Export expired or exceeds 10-minute window.');
  assert(input.profile&&Object.getPrototypeOf(input.profile)===Object.prototype,'Invalid profile.');
  assert(Object.keys(input.profile).every(k=>KEYS.includes(k)),'Profile contains unsupported or sensitive fields.');
  const profile={};
  for(const k of KEYS){const v=input.profile[k];if(v==null||v==='')continue;assert(typeof v==='string'&&v.trim()===v&&v.length<=250&&!/[\x00-\x1f\x7f]/.test(v),'Invalid confirmed '+DISPLAY[k]+'.');if(k==='email')assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),'Invalid email.');if(k==='phone')assert(/^[+0-9(). -]{5,35}$/.test(v),'Invalid phone.');profile[k]=v;}
  assert(Object.keys(profile).length,'No confirmed fields to fill.');
  let resume=null;if(input.resume!=null){assert(Object.getPrototypeOf(input.resume)===Object.prototype&&Object.keys(input.resume).length===1&&typeof input.resume.fileName==='string'&&input.resume.fileName.length>0&&input.resume.fileName.length<=250&&!/[\x00-\x1f\x7f/\\]/.test(input.resume.fileName),'Invalid résumé metadata.');resume={fileName:input.resume.fileName};}
  if(job.provider==='FIXTURE'){const synthetic={firstName:'Fixture',lastName:'Candidate',fullName:'Fixture Candidate',email:'fixture@example.test',phone:'+1 555 0100'};assert(Object.keys(profile).every(k=>profile[k]===synthetic[k]),'Local fixture accepts fictional values only.');}
  return {job,profile,resume};
}
function pageAllowed(raw,job){const actual=canonical(raw);assert(actual.provider===job.provider&&actual.key===job.key,'Current tab does not match exported individual job.');return actual;}
function visible(el,doc){if(el.disabled||el.readOnly||!el.isConnected||el.getAttribute('aria-disabled')==='true')return false;for(let e=el;e&&e.nodeType===1;e=e.parentElement){if(e.hidden||e.hasAttribute('inert')||e.getAttribute('aria-hidden')==='true')return false;const css=doc.defaultView?.getComputedStyle(e);if(css&&(css.display==='none'||css.visibility==='hidden'||css.opacity==='0'))return false;}const r=el.getBoundingClientRect();return r.width>0&&r.height>0;}
function labels(el,doc){const values=Array.from(el.labels||[]).map(l=>l.textContent||'');const aria=el.getAttribute('aria-label');if(aria)values.push(aria);for(const id of (el.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean)){const l=doc.getElementById(id);if(l)values.push(l.textContent||'');}return values.map(v=>String(v).trim()).filter(Boolean);}
function identify(el,doc,provider){const type=String(el.type||'text').toLowerCase(),name=String(el.getAttribute('name')||''),id=String(el.id||''),lab=labels(el,doc),ac=el.getAttribute('autocomplete')||'',ph=el.getAttribute('placeholder')||'';
  if(!['text','email','tel'].includes(type)||!visible(el,doc)||restricted.test([name,id,ac,ph,...lab].join(' '))||/one-time-code|cc-|password/i.test(ac))return null;
  const candidates=KEYS.filter(k=>IDENTITIES[k].includes(norm(name))||IDENTITIES[k].includes(norm(id)));if(candidates.length!==1)return null;const key=candidates[0];
  if(provider==='LEVER'&&['firstName','lastName'].includes(key))return null;
  if(provider==='GREENHOUSE'&&key==='fullName')return null;
  if(key==='email'&&!['text','email'].includes(type)||key==='phone'&&!['text','tel'].includes(type)||['fullName','firstName','lastName'].includes(key)&&type!=='text')return null;
  if(lab.length&&!lab.every(l=>LABELS[key].includes(norm(l))))return null;
  return {key,name,id,type,labels:lab.map(norm)};
}
function safeForm(form,raw,job){
 const action=form.getAttribute('action');
 if(!action)return true;
 try{
   const u=new URL(action,raw);
   if(u.username||u.password||u.port&&job.provider!=='FIXTURE')return false;
   try{if(canonical(u.href).key===job.key)return true;}catch{}
   if(job.provider==='GREENHOUSE'&&u.protocol==='https:'&&u.hostname==='boards-api.greenhouse.io'){
     const p=new URL(job.key).pathname.split('/').filter(Boolean);
     return u.pathname.replace(/\/$/,'')==='/v1/boards/'+p[0]+'/jobs/'+p[2];
   }
 }catch{}
 return false;
}
function inspect(input,raw,doc,now=Date.now()){
 const payload=validated(input,now),job=pageAllowed(doc?.defaultView?.location?.href || raw,payload.job);
 assert(doc&&doc.forms,'Open a supported top-level form.');
 const forms=Array.from(doc.forms).filter(form=>safeForm(form,raw,job)&&!Array.from(form.elements||[]).some(el=>String(el.type||'').toLowerCase()==='password')).map((form,formIndex)=>{const inputs=Array.from(form.elements||[]).filter(e=>e.tagName==='INPUT');const candidates=inputs.map((el,inputIndex)=>({el,inputIndex,identity:identify(el,doc,job.provider)})).filter(x=>x.identity);return{form,formIndex,candidates};}).filter(x=>x.candidates.some(y=>y.identity.key==='email')&&x.candidates.some(y=>['fullName','firstName','lastName'].includes(y.identity.key)));
 assert(forms.length===1,'No unambiguous supported application form found; open and review the full form manually.');
 const f=forms[0],counts={},fields=[],skipped=[],fieldByKey=new Map();
 for(const {identity} of f.candidates)counts[identity.key]=(counts[identity.key]||0)+1;
 for(const x of f.candidates){const{key,name,id,type,labels:lab}=x.identity;
   if(counts[key]!==1){skipped.push({label:DISPLAY[key],reason:'Ambiguous fields; complete manually.'});continue;}
   const value=payload.profile[key];if(!value){skipped.push({label:DISPLAY[key],reason:'Confirmed value unavailable.'});continue;}
   if(x.el.maxLength>=0&&value.length>x.el.maxLength){skipped.push({label:DISPLAY[key],reason:'Field length exceeded.'});continue;}
   if(x.el.value){skipped.push({label:DISPLAY[key],reason:x.el.value===value?'Already present.':'Existing value will not be replaced.'});continue;}
   const descriptor=JSON.stringify([job.key,f.formIndex,x.inputIndex,key,name,id,type,lab]);fields.push({key,label:DISPLAY[key],value,descriptor});fieldByKey.set(key,x.el);
 }
 const remaining=Array.from(f.form.elements||[]).filter(e=>['INPUT','SELECT','TEXTAREA'].includes(e.tagName)&&!['hidden','submit','button','reset','image'].includes(String(e.type||'').toLowerCase())&&visible(e,doc));
 const unknown=remaining.filter(el=>!f.candidates.some(c=>c.el===el));
 return {job:job.key,provider:job.provider,fields,skipped,unmatchedCount:unknown.length,requiredCount:unknown.filter(e=>e.required).length,fileCount:remaining.filter(e=>e.type==='file').length,resume:payload.resume?.fileName||null,fieldByKey};
}
function preview(input,raw,doc,now=Date.now()){const{fieldByKey,...safe}=inspect(input,raw,doc,now);return safe;}
function fill(input,raw,doc,approved,now=Date.now()){
 assert(Array.isArray(approved)&&approved.length>0&&approved.length<=KEYS.length,'Select fields explicitly before filling.');
 assert(new Set(approved.map(x=>x.key)).size===approved.length,'Duplicate approval.');
 const plan=inspect(input,raw,doc,now);
 for(const a of approved){const f=plan.fields.find(x=>x.key===a.key);assert(f&&f.descriptor===a.descriptor&&f.value===a.value,'Form changed since review; inspect again.');}
 const filled=[],failed=[];
 // Re-read all descriptors after each field because an employer page may reactively re-render.
 for(const a of approved){let refreshed;try{refreshed=inspect(input,raw,doc,now);}catch{failed.push({key:a.key,reason:'Form changed.'});continue;}
   const f=refreshed.fields.find(x=>x.key===a.key),el=refreshed.fieldByKey.get(a.key);
   if(!f||f.descriptor!==a.descriptor||f.value!==a.value||!el||!visible(el,doc)||el.value){failed.push({key:a.key,reason:'Field changed; not overwritten.'});continue;}
   try{const proto=doc.defaultView?.HTMLInputElement?.prototype,native=proto&&Object.getOwnPropertyDescriptor(proto,'value')?.set;if(native)native.call(el,a.value);else el.value=a.value;el.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));el.dispatchEvent(new doc.defaultView.Event('change',{bubbles:true}));if(el.value===a.value)filled.push(a.key);else failed.push({key:a.key,reason:'Page did not retain value.'});}catch{failed.push({key:a.key,reason:'Field could not be filled.'});}
 }
 return {filled,failed,notice:'Review remaining fields, attach résumé yourself and submit yourself. No application was submitted by ApplyOne.'};
}
return {canonical,validated,pageAllowed,preview,fill};
});
