'use strict';
const payload={version:1,provider:'FIXTURE',jobUrl:'http://127.0.0.1:4177/fixture.html',profile:{firstName:'Fixture',lastName:'Candidate',fullName:'Fixture Candidate',email:'fixture@example.test',phone:'+1 555 0100'},resume:{fileName:'fictional-resume.pdf'},expiresAt:new Date(Date.now()+600000).toISOString()};
let plan=null,submitCount=0;
const status=value=>{document.getElementById('result').textContent=value;};
document.getElementById('application').addEventListener('submit',e=>{e.preventDefault();submitCount++;status('Fixture prevented submission. Count '+submitCount);});
document.getElementById('inspect').addEventListener('click',()=>{try{plan=ApplyOneFormAssist.preview(payload,location.href,document);status('Review: '+plan.fields.map(x=>x.label+'='+x.value).join(', ')+'; '+plan.unmatchedCount+' untouched controls.');document.getElementById('fill').disabled=!plan.fields.length;}catch(e){status(e.message);}});
document.getElementById('fill').addEventListener('click',()=>{try{if(!plan)throw Error('Inspect first.');const result=ApplyOneFormAssist.fill(payload,location.href,document,plan.fields);status('Filled '+result.filled.join(', ')+'; protected or unknown controls unchanged. Submit count '+submitCount);document.getElementById('fill').disabled=true;}catch(e){status(e.message);}});
