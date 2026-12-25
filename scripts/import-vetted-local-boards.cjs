'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const base='http://localhost:3002/api/v1';
const boards=[
 {name:'Drivetrain',industry:'FP&A SaaS',url:'https://jobs.lever.co/drivetrain'},
 {name:'Wayground',industry:'Education technology',url:'https://jobs.lever.co/Wayground'},
 {name:'Merkle Science',industry:'Blockchain compliance and data',url:'https://jobs.lever.co/merklescience'},
 {name:'Woven by Toyota',industry:'Mobility and AI engineering',url:'https://jobs.lever.co/woven-by-toyota'},
 {name:'Neuron7',industry:'Enterprise AI and software',url:'https://jobs.lever.co/neuron7'},
 {name:'Enterpret',industry:'AI customer intelligence',provider:'GREENHOUSE',url:'https://job-boards.greenhouse.io/enterpret'},
 {name:'CloudSEK',industry:'Cybersecurity',provider:'GREENHOUSE',url:'https://job-boards.greenhouse.io/cloudsek'}
];
(async()=>{
 const {admin}=JSON.parse(fs.readFileSync(fs.existsSync('.runtime-local/local-admin.json')?'.runtime-local/local-admin.json':'.local-dev/test-accounts.json','utf8'));
 const login=await fetch(base+'/auth/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(admin)});assert.ok(login.ok,'Local admin login required');const token=(await login.json()).data.accessToken;
 async function api(path,method='GET',data){const res=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});const j=await res.json();if(!res.ok)throw Error(path+' HTTP '+res.status+' '+j.message);return j.data;}
 const directory=await api('/companies?limit=100'),list=directory.items||directory;
 for(const board of boards){
   let company=list.find(c=>c.name===board.name);
   if(!company) company=await api('/companies','POST',{name:board.name,industry:board.industry,careerPage:board.url});
   else if(!company.industry)await api('/companies/'+encodeURIComponent(company.id),'PATCH',{industry:board.industry});
   const source=await api('/job-imports','POST',{companyId:company.id,provider:board.provider||'LEVER',boardUrl:board.url});
   if(process.argv.includes('--scheduler-only'))console.log(board.name,'configured for due scheduler check, not imported yet');
   else {const result=await api('/job-imports/'+encodeURIComponent(source.id)+'/trigger','POST',{});console.log(board.name,JSON.stringify({status:result.status,added:result.jobsAdded,updated:result.jobsUpdated,closed:result.jobsClosed,error:result.errorMessage||null}));}
 }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
