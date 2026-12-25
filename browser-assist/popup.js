'use strict';
const core=globalThis.ApplyOneFormAssist,$=id=>document.getElementById(id);
let plan=null,tabId=null,input=null;
const status=message=>{$('status').textContent=message;};
function reset(){plan=null;tabId=null;input=null;$('review').hidden=true;$('fields').replaceChildren();$('skipped').replaceChildren();$('approve').checked=false;$('fill').disabled=true;}
function updateButton(){$('fill').disabled=!plan||!$('approve').checked||!$('fields').querySelector('input:checked');}
$('payload').addEventListener('input',()=>{reset();status('Inspect the edited export again.');});$('approve').addEventListener('change',updateButton);
async function activeTab(){const[tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!tab||typeof tab.id!=='number'||!tab.url)throw Error('Open intended application form first.');return tab;}
async function call(tab,method,data,approved=[]){
 await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js']});
 const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:(method,payload,approved)=>{try{return{ok:true,data:method==='preview'?globalThis.ApplyOneFormAssist.preview(payload,location.href,document):globalThis.ApplyOneFormAssist.fill(payload,location.href,document,approved)};}catch(e){return{ok:false,error:String(e.message||'Form unavailable.')};}},args:[method,data,approved]});
 if(!result?.result?.ok)throw Error(result?.result?.error||'No supported top-level form available.');return result.result.data;
}
$('inspect').addEventListener('click',async()=>{
 reset();$('inspect').disabled=true;
 try{const parsed=JSON.parse($('payload').value),verified=core.validated(parsed),tab=await activeTab();core.pageAllowed(tab.url,verified.job);const result=await call(tab,'preview',parsed);input=parsed;tabId=tab.id;plan=result;
   for(const f of result.fields){const label=document.createElement('label');label.className='field';const check=document.createElement('input');check.type='checkbox';check.value=f.key;check.checked=false;check.addEventListener('change',updateButton);const content=document.createElement('div');content.textContent=f.label;const value=document.createElement('span');value.textContent=f.value;content.append(value);label.append(check,content);$('fields').append(label);}
   for(const s of result.skipped){const p=document.createElement('p');p.textContent=s.label+': '+s.reason;$('skipped').append(p);}
   const remaining=document.createElement('p');remaining.textContent=result.unmatchedCount+' other controls untouched; '+result.requiredCount+' required. '+(result.fileCount?'Attach résumé yourself'+(result.resume?' ('+result.resume+')':'')+'. ':'')+'Complete remaining questions manually.';$('skipped').append(remaining);
   $('review').hidden=false;status(result.provider+' posting: '+result.job+' — '+result.fields.length+' empty basic fields available.');
 }catch(e){status('Not filled: '+(e instanceof SyntaxError?'Paste valid JSON.':e.message));}finally{$('inspect').disabled=false;}
});
$('fill').addEventListener('click',async()=>{
 const approved=plan?.fields.filter(f=>$('fields').querySelector('input[value="'+f.key+'"]')?.checked)||[];
 if(!$('approve').checked||!approved.length){status('Review and choose fields first.');return;}
 $('fill').disabled=true;$('inspect').disabled=true;
 try{const verified=core.validated(input),tab=await activeTab();core.pageAllowed(tab.url,verified.job);if(tab.id!==tabId)throw Error('Active tab changed; review again.');const result=await call(tab,'fill',input,approved);reset();$('payload').value='';status(result.filled.length+' field(s) filled; '+result.failed.length+' changed/unavailable. '+result.notice);}catch(e){reset();status('Review again: '+e.message);}finally{$('inspect').disabled=false;}
});
