'use strict';
const supported = new Set(['first_name','last_name','name','email','phone','resume']);
function officialJobUrl(raw) {
 try {
  const u=new URL(String(raw||''));
  if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
  const p=u.pathname.split('/').filter(Boolean);
  if(u.hostname==='jobs.lever.co'&&p.length>=2&&p.length<=3&&/^[\w-]+$/.test(p[0])&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p[1])&&(p.length===2||p[2]==='apply'))return 'https://jobs.lever.co/'+p[0]+'/'+p[1];
  if(['boards.greenhouse.io','job-boards.greenhouse.io'].includes(u.hostname)&&p.length===3&&/^[\w-]+$/.test(p[0])&&p[1]==='jobs'&&/^\d+$/.test(p[2]))return 'https://job-boards.greenhouse.io/'+p[0]+'/jobs/'+p[2];
 }catch{} return null;
}
function candidatePayload(task,profile,resume,body,now=new Date()){
 if(body?.consent!==true)throw Error('Confirm per-application form-assist consent.');
 const jobUrl=officialJobUrl(task.applicationUrl);
 if(!jobUrl||!['GREENHOUSE','LEVER'].includes(task.sourceName))throw Error('Official Greenhouse or Lever listing required.');
 if(!profile)throw Error('Active candidate profile required.');
 if((task.sourceName==='LEVER')!==jobUrl.startsWith('https://jobs.lever.co/'))throw Error('Employer source does not match listing.');
 const firstName=typeof body.firstName==='string'?body.firstName.trim().replace(/\s+/g,' '):'';
 const lastName=typeof body.lastName==='string'?body.lastName.trim().replace(/\s+/g,' '):'';
 const fullName=String(profile?.fullName||'').trim().replace(/\s+/g,' ');
 if(!firstName||!lastName||firstName.length>100||lastName.length>100||/[<>@]|https?:/i.test(firstName+lastName)||(firstName+' '+lastName).toLowerCase()!==fullName.toLowerCase())throw Error('Confirm first and last name exactly as in your saved profile.');
 const email=String(profile.email||'').trim(),phone=String(profile.phone||'').trim();
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254||!phone||phone.length>50||!resume?.fileName)throw Error('Confirmed email, phone and current active resume are required.');
 return {version:1,jobUrl,provider:task.sourceName,profile:{firstName,lastName,fullName,email,phone},resume:{fileName:String(resume.fileName).slice(0,250)},expiresAt:new Date(now.getTime()+600000).toISOString()};
}
function classify(job){
 if(!Array.isArray(job?.questions))return {status:'REVIEW_REQUIRED',knownFields:[],requiresReview:['Employer form questions unavailable; inspect the form yourself.','Upload the resume yourself.']};
 const known=new Set(),review=new Set(['Upload the resume yourself.','Review employer eligibility and all legal consent before submission.']);
 for(const question of job.questions.slice(0,50)){
  const fields=Array.isArray(question.fields)?question.fields:[];
  for(const f of fields){if(supported.has(f?.name))known.add(f.name);else if(question.required)review.add('Required employer-specific question; answer it yourself.');}
  if(question.required&&!fields.length)review.add('Required employer-specific question; answer it yourself.');
 }
 for(const k of ['location_questions','compliance','data_compliance','demographic_questions'])if(job[k]&&Object.keys(job[k]).length)review.add('Employer-specific personal or consent fields require your review.');
 return {status:'PUBLIC_SCHEMA_REVIEWED',knownFields:[...known],requiresReview:[...review]};
}
async function discover(task,fetcher=fetch){
 const url=officialJobUrl(task.applicationUrl);
 const fallback={status:'PAGE_REVIEW_REQUIRED',knownFields:[],requiresReview:['Inspect the official application form and all required questions yourself.','Upload your resume manually; no submission is performed.']};
 if(!url||task.sourceName!=='GREENHOUSE'||!url.startsWith('https://job-boards.greenhouse.io/'))return fallback;
 const p=new URL(url).pathname.split('/').filter(Boolean);
 if(p.length!==3)return fallback;
 try{
  const endpoint=`https://boards-api.greenhouse.io/v1/boards/${p[0]}/jobs/${p[2]}?questions=true`;
  const response=await fetcher(endpoint,{signal:AbortSignal.timeout(5000),redirect:'error',headers:{Accept:'application/json'}});
  if(!response.ok||Number(response.headers?.get('content-length')||0)>1000000)return fallback;
  const text=await response.text();if(text.length>1000000)return fallback;
  const job=JSON.parse(text);if(String(job.id)!==p[2]||(job.title&&String(job.title).trim()!==task.title))return {...fallback,status:'POSTING_CHANGED',requiresReview:['Employer posting may have changed; verify the role before filling.']};
  return classify(job);
 }catch{return fallback;}
}
module.exports={officialJobUrl,candidatePayload,classify,discover};
