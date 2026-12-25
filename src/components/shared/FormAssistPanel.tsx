import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { agentApi, type AgentTask, type FormAssistResult } from '@/services/api/apiClient';

const field = 'block w-full mt-1 border border-border-light dark:border-border-dark rounded-lg px-3 py-2 bg-transparent text-sm';
const labels: Record<string,string> = {firstName:'First name',lastName:'Last name',fullName:'Full name',email:'Email',phone:'Phone'};
function safeEmployerLink(value:string){
  try {
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password&&['jobs.lever.co','job-boards.greenhouse.io','boards.greenhouse.io'].includes(url.hostname)?url.href:null;
  }catch{return null;}
}
export default function FormAssistPanel({task,onPrepared,disabled}:{task:AgentTask;onPrepared:()=>void|Promise<void>;disabled:boolean}){
  const [open,setOpen]=useState(false),[firstName,setFirstName]=useState(''),[lastName,setLastName]=useState('');
  const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[result,setResult]=useState<FormAssistResult|null>(null);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[expired,setExpired]=useState(false);
  const epoch=useRef(0);
  useEffect(()=>()=>{epoch.current++;},[]);
  useEffect(()=>{
    if(!result)return;
    const until=Date.parse(result.payload.expiresAt)-Date.now();
    if(!Number.isFinite(until)||until<=0){setResult(null);setExpired(true);return;}
    const timer=window.setTimeout(()=>{setResult(null);setExpired(true);setNotice('');},Math.min(until,2147483647));
    return()=>window.clearTimeout(timer);
  },[result]);
  const reset=()=>{epoch.current++;setOpen(false);setResult(null);setFirstName('');setLastName('');setConsent(false);setNotice('');setError('');setExpired(false);setBusy(false);};
  const prepare=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(busy||disabled||!consent||!firstName.trim()||!lastName.trim())return;
    const request=++epoch.current;
    setBusy(true);setNotice('');setError('');setExpired(false);
    try{
      const response=await agentApi.formAssist(task.key,{consent:true,firstName:firstName.trim(),lastName:lastName.trim()});
      if(epoch.current!==request)return;
      if(response.payload.version!==1||!response.payload.profile||!safeEmployerLink(response.payload.jobUrl))throw new Error('Official employer destination or payload could not be verified.');
      const remaining=Date.parse(response.payload.expiresAt)-Date.now();
      if(!Number.isFinite(remaining)||remaining<=0||remaining>10*60*1000+5000)throw new Error('Invalid or expired preview. Please prepare again.');
      setResult(response);setConsent(false);setFirstName('');setLastName('');
      await onPrepared();
    }catch(e){if(epoch.current===request)setError(e instanceof Error?e.message:'Unable to prepare form-assist payload.');}
    finally{if(epoch.current===request)setBusy(false);}
  };
  const payloadReady=()=>{
    if(!result||Date.parse(result.payload.expiresAt)<=Date.now()){setResult(null);setExpired(true);return null;}
    return JSON.stringify(result.payload,null,2);
  };
  const download=()=>{
    const text=payloadReady();if(!text)return;
    const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='applyone-form-assist.json';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    setNotice('Downloaded private JSON. Delete the file after use.');
  };
  const copy=async()=>{
    const text=payloadReady();if(!text)return;
    try{await navigator.clipboard.writeText(text);setNotice('Copied private details. Paste only into your own trusted form-assist extension and clear your clipboard afterwards.');}
    catch{setError('Clipboard unavailable. Use the private JSON download instead.');}
  };
  if(!open)return <Button size="sm" variant="outline" disabled={disabled} onClick={()=>setOpen(true)}>Prepare form assist</Button>;
  return <section className="rounded-xl border border-border-light dark:border-border-dark p-4 space-y-4" aria-label="Manual form assistance">
    <div className="flex flex-wrap justify-between gap-2"><div><h4 className="font-bold">Browser form assist · candidate controlled</h4><p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-1">Prepare an expiring export for {task.company} only. This never sends or submits an application. You must review every field, upload your résumé yourself and submit on the employer site.</p></div><Button size="sm" variant="ghost" disabled={busy} onClick={reset}>Close and clear</Button></div>
    {!result?<form className="space-y-3" onSubmit={prepare}>
      {expired&&<p role="status" className="text-sm text-amber-700 dark:text-amber-300">The previous export expired. Prepare again if needed.</p>}
      <div className="grid sm:grid-cols-2 gap-3"><label className="text-sm">First name from your saved profile<input required maxLength={100} autoComplete="given-name" className={field} value={firstName} onChange={e=>setFirstName(e.target.value)}/></label><label className="text-sm">Last name from your saved profile<input required maxLength={100} autoComplete="family-name" className={field} value={lastName} onChange={e=>setLastName(e.target.value)}/></label></div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>I consent to preparing my confirmed name, saved email, phone, and résumé filename for this specific official employer form. Nothing is sent to the employer.</span></label>
      <Button type="submit" loading={busy} disabled={disabled||!consent||!firstName.trim()||!lastName.trim()}>Generate private preview</Button>
    </form>:<>
      <p className="text-sm font-semibold">Official destination · {result.payload.provider}</p><div className="break-all text-xs">{result.payload.jobUrl}</div>
      <dl className="grid sm:grid-cols-2 gap-3 text-sm">{Object.entries(result.payload.profile).map(([key,value])=><div className="rounded-lg border border-border-light dark:border-border-dark p-2 break-words" key={key}><dt className="text-xs text-text-secondary-light dark:text-text-secondary-dark">{labels[key]||key}</dt><dd className="font-semibold">{value||'Not available — enter manually'}</dd></div>)}<div className="rounded-lg border border-border-light dark:border-border-dark p-2 break-words"><dt className="text-xs">Résumé to upload manually</dt><dd className="font-semibold">{result.payload.resume?.fileName||'Not available'}</dd></div></dl>
      <div className="rounded-lg bg-bg-alt-light dark:bg-bg-alt-dark p-3 space-y-2 text-sm"><p><strong>Form schema:</strong> {result.schema.status.replaceAll('_',' ')}</p><p><strong>Recognized fields:</strong> {result.schema.knownFields?.length?result.schema.knownFields.join(', '):'None confirmed'}</p><p><strong>Manual review required:</strong> {result.schema.requiresReview?.length?result.schema.requiresReview.join(', '):'Review the complete official form yourself.'}</p></div>
      <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Expires {new Date(result.payload.expiresAt).toLocaleString()}. Closing this preview clears the in-memory copy. Install the optional constrained browser extension manually using browser-assist/README.md; ApplyOne does not install it for you. Custom screening, consent, missing fields, and résumé uploads always need your review.</p>
      <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">JSON and clipboard contain private details. Save or copy only if you trust the destination; delete files and clear your clipboard afterwards.</p>
      <div className="flex flex-wrap gap-2 items-center"><Button size="sm" variant="outline" onClick={download}>Download private JSON</Button><Button size="sm" variant="outline" onClick={copy}>Copy private JSON</Button>{safeEmployerLink(result.payload.jobUrl)&&<a className="text-sm font-semibold underline text-primary" href={safeEmployerLink(result.payload.jobUrl)!} target="_blank" rel="noopener noreferrer">Open official form ↗</a>}</div>
    </>}
    {notice&&<p className="text-xs font-medium" role="status">{notice}</p>}
    {error&&<p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
  </section>;
}
