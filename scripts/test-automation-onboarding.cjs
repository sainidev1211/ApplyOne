'use strict';
// UI integration test only. Requires the separate isolated API on 3003 + its old
// test Mongo/SQL namespace and jsdom installed in .local-dev/onboarding-ui-test.
// No live runtime account, Google login, employer submission, or payment is used.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
if(process.env.APPLYONE_ISOLATED_UI_TEST!=='true')throw Error('Explicit isolated UI test flag required.');
const {PDFDocument,StandardFonts}=require('pdf-lib');
const {JSDOM}=require(path.join(root,'.local-dev/onboarding-ui-test/node_modules/jsdom'));
const base='http://localhost:3003/api/v1';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const pdf=await PDFDocument.create();const p=pdf.addPage(),font=await pdf.embedFont(StandardFonts.Helvetica);p.drawText('Controlled UI test résumé. Software engineering, React and Python projects.',{x:25,y:650,font,size:10});
 const form=new FormData(),password='ControlUiA1'+randomUUID();
 for(const [k,v] of Object.entries({email:'automation-ui-'+randomUUID()+'@example.test',fullName:'Isolated Automation UI Candidate',password,confirmPassword:password,phone:'0000000000',accountType:'STUDENT',employmentTypes:'INTERNSHIP'}))form.set(k,v);
 form.set('resume',new Blob([await pdf.save()],{type:'application/pdf'}),'isolated-ui-test.pdf');
 const signup=await fetch(base+'/auth/signup',{method:'POST',body:form});assert.equal(signup.status,201);const auth=(await signup.json()).data;
 const api=async(path,{method='GET',body}={})=>{const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+auth.accessToken,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:(await r.json()).data};};
 const actual=await api('/agent');assert.equal(actual.data.settings.enabled,false);assert.equal(actual.data.entitlement.allowed,false);assert.equal(actual.data.workflow.dryRun,true);assert.equal(actual.data.workflow.usage.monthlyLimit,0);
 const wrong=await api('/agent/settings',{method:'POST',body:{...actual.data.settings,enabled:true}});assert.ok([400,403].includes(wrong.status));
 const dom=new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>',{url:'http://localhost:3000/dashboard/automation',pretendToBeVisual:true});
 const w=dom.window;
 for(const k of ['window','document','localStorage','sessionStorage','MutationObserver','HTMLElement','Element','SVGElement','HTMLInputElement','HTMLTextAreaElement','Event','MouseEvent','CustomEvent','Node','DOMException','getComputedStyle','requestAnimationFrame','cancelAnimationFrame'])Object.defineProperty(globalThis,k,{value:k==='window'?w:typeof w[k]==='function'&&['getComputedStyle','requestAnimationFrame','cancelAnimationFrame'].includes(k)?w[k].bind(w):w[k],configurable:true,writable:true});
 Object.defineProperty(globalThis,'navigator',{value:w.navigator,configurable:true});
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){},dispatchEvent(){return false;}});
 w.HTMLElement.prototype.scrollIntoView=function(){this.dataset.scrolled='true';};
 w.HTMLElement.prototype.scrollTo=function(){};
 w.ResizeObserver=class{observe(){}disconnect(){}unobserve(){}};
 globalThis.ResizeObserver=w.ResizeObserver;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 w.localStorage.setItem('applyone_app_session',JSON.stringify({token:auth.accessToken,user:auth.user}));
 process.env.VITE_API_URL='http://localhost:3003';process.env.VITE_LOCAL_PORTALS='true';
 const {createServer}=await import('vite');
 const vite=await createServer({root,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
 const React=require('react'),{createRoot}=require('react-dom/client'),{act}=React;
 const {App}=await vite.ssrLoadModule('/src/App.tsx');const app=createRoot(w.document.getElementById('root'));
 const text=()=>w.document.body.textContent||'';
 const waitFor=async(fn,label)=>{for(let i=0;i<100;i++){if(fn())return;await act(async()=>{await wait(50);});}throw Error('UI missing: '+label);};
 const button=label=>[...w.document.querySelectorAll('button')].find(x=>x.textContent?.trim().includes(label));
 const link=label=>[...w.document.querySelectorAll('a')].find(x=>x.textContent?.trim().includes(label));
 async function click(el){assert.ok(el);await act(async()=>{el.click();await wait(30)});}
 function fill(el,value){assert.ok(el);Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new w.Event('input',{bubbles:true}));el.dispatchEvent(new w.Event('change',{bubbles:true}));}
 try{
  await act(async()=>{app.render(React.createElement(App));});
  await waitFor(()=>link('View subscription plans')&&text().includes('Subscription required'),'authenticated paid onboarding CTA');
  assert.match(text(),/How ApplyOne helps you apply/);assert.match(text(),/Get ready in a few steps/);assert.ok(!w.document.getElementById('automation-preferences'));assert.match(text(),/₹9\.97 per day/);assert.match(text(),/₹13\.30 per day/);assert.match(text(),/₹16\.63 per day/);
  assert.equal([...w.document.querySelectorAll('button')].filter(x=>x.textContent?.includes('Buy subscription')&&x.disabled).length,3);
  await click(button('View preferences & history'));await waitFor(()=>w.document.getElementById('automation-preferences'),'real matching setup revealed');
  await waitFor(()=>w.document.getElementById('automation-preferences')?.dataset.scrolled==='true','focus/scroll to actual setup');
  const inputs=[...w.document.querySelectorAll('input')],roles=inputs.find(x=>x.getAttribute('placeholder')==='Software engineer, AI intern'),skills=inputs.find(x=>x.getAttribute('placeholder')==='Python, React, SQL');
  await act(async()=>{fill(roles,'Software engineer');fill(skills,'React, Python');});
  const consent=[...w.document.querySelectorAll('label')].find(x=>x.textContent?.includes('I authorize ApplyOne'))?.querySelector('input');await click(consent);
  await waitFor(()=>button('Save & enable agent')?.disabled,'paid gate on enable');
  assert.equal(button('Find matches').disabled,true);assert.match(text(),/Dry-run only/);assert.match(text(),/Monthly attempts remaining/);assert.match(text(),/Recorded run history/);assert.ok(!button('Submit once'));assert.match(text(),/Optional background applications/);assert.equal(button('Authorize \/ renew').disabled,true);assert.ok(button('Download application history'));
  const denied=await api('/agent/settings',{method:'POST',body:{...actual.data.settings,enabled:true,consent:true,roles:['Software engineer'],skills:['React','Python']}});
  assert.equal(denied.status,403);
  assert.equal((await api('/agent')).data.settings.enabled,false);
  await click(button('Save & pause'));await waitFor(()=>!button('Save & pause').disabled,'free save and pause');
  assert.equal((await api('/agent')).data.settings.enabled,false);
  await click(link('Review Professional plan'));await waitFor(()=>w.location.pathname==='/dashboard/subscriptions'&&text().includes('Selected plan preview'),'real Billing plan selection');
  assert.match(text(),/Professional · ₹299\/month/);assert.match(text(),/10 matches per day and 60 application attempts per month/);assert.match(text(),/Approx\. ₹9\.97\/day/);assert.match(text(),/Real purchase unavailable/);
  const cfg=await api('/payments/checkout-config');assert.equal(cfg.data.enabled,false);
  assert.match(text(),/No payment required/);await waitFor(()=>text().includes('Paid subscription required'),'billing entitlement status loaded');
  console.log('PASS actual AppRoutes and real isolated authenticated API: free user can view preferences/history, paid gate prevents enabling or preparation, pause persists, plans navigate to billing, disabled checkout, no real payment/submission.');
 }finally{
  const latest=await api('/agent');if(latest.data?.settings?.enabled)await api('/agent/settings',{method:'POST',body:{...latest.data.settings,enabled:false}});
  await api('/auth/logout',{method:'POST'});
  await act(async()=>{app.unmount();});await vite.close();dom.window.close();
 }
})().catch(e=>{console.error(e.stack||e.message);process.exitCode=1});
