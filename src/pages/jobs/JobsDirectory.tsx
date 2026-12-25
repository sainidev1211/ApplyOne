import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import AutomationUpgrade from '@/components/shared/AutomationUpgrade';
import { Container } from '@/components/ui/Container';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SEO } from '@/components/shared/SEO';
import ManualApplicationForm, { safeEmployerLink } from '@/components/shared/ManualApplicationForm';
import { useAuthStore } from '@/store/authStore';
import { liveJobsApi, savedJobsApi, type LiveJob, type LiveJobFreshness } from '@/services/api/apiClient';
const field='block w-full mt-1 border border-border-light dark:border-border-dark rounded-lg p-2 bg-transparent';
const timestamp=(value?:string|null)=>value? new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'Not yet fetched';
export default function JobsDirectory({embedded=false,onChanged}:{embedded?:boolean;onChanged?:()=>void}={}) {
  const [params,setParams]=useSearchParams(), route=useLocation();
  const { user, profile, initialized }=useAuthStore();
  const candidate=Boolean(user && profile?.role?.toUpperCase() === 'USER');
  const q=params.get('q')||'', location=params.get('location')||'', type=params.get('type')||'', page=Number(params.get('page'))||1;
  const company=params.get('company')||'', domain=params.get('domain')||'', mode=params.get('mode')||'';
  const [term,setTerm]=useState(q),[place,setPlace]=useState(location),[kind,setKind]=useState(type);
  const [companyTerm,setCompanyTerm]=useState(company),[domainTerm,setDomainTerm]=useState(domain),[workMode,setWorkMode]=useState(mode);
  const [jobs,setJobs]=useState<LiveJob[]>([]),[total,setTotal]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const [freshness,setFreshness]=useState<LiveJobFreshness>();
  const [refresh,setRefresh]=useState(0),[recordJob,setRecordJob]=useState<LiveJob|null>(null);
  const [reported,setReported]=useState<Set<string>>(new Set());
  const [saved,setSaved]=useState<Set<string>>(new Set()),[saveLoading,setSaveLoading]=useState(true);
  const [saveBusy,setSaveBusy]=useState<string|null>(null),[saveError,setSaveError]=useState('');
  const ownerRef=useRef(user?.id);ownerRef.current=user?.id;
  useEffect(()=>{let active=true;setSaved(new Set());setSaveError('');setSaveLoading(true);
    if(!candidate||!jobs.length){setSaveLoading(false);return;}
    savedJobsApi.contains(jobs.map(j=>j.id)).then(r=>{if(active)setSaved(new Set(r.jobIds));}).catch(()=>{if(active)setSaveError('Could not check saved jobs. Refresh listings to retry.');}).finally(()=>{if(active)setSaveLoading(false);});
    return()=>{active=false;};
  },[candidate,user?.id,jobs]);
  const toggleSaved=async(jobId:string)=>{const owner=user?.id;setSaveBusy(jobId);setSaveError('');try{
    const result=await (saved.has(jobId)?savedJobsApi.remove(jobId):savedJobsApi.save(jobId));
    if(ownerRef.current===owner){onChanged?.();setSaved(prev=>{const next=new Set(prev);if(result.saved)next.add(jobId);else next.delete(jobId);return next;});}
  }catch(e){if(ownerRef.current===owner)setSaveError(e instanceof Error?e.message:'Could not update your watchlist.');}finally{if(ownerRef.current===owner)setSaveBusy(null);}};
  useEffect(()=>{setTerm(q);setPlace(location);setKind(type);setCompanyTerm(company);setDomainTerm(domain);setWorkMode(mode);},[q,location,type,company,domain,mode]);
  useEffect(()=>{
    let active=true;setLoading(true);setError('');
    liveJobsApi.search(q,location,type,page,{company,domain,mode}).then(r=>{
      if(active){setJobs(r.items);setTotal(r.total);setFreshness(r.freshness);}
    }).catch(()=>{if(active){setJobs([]);setTotal(0);setFreshness(undefined);setError('Job directory could not be loaded. Please retry.');}}).finally(()=>active&&setLoading(false));
    return()=>{active=false;};
  },[q,location,type,page,company,domain,mode,refresh]);
  useEffect(()=>{const timer=window.setInterval(()=>{if(document.visibilityState==='visible'&&!recordJob)setRefresh(n=>n+1);},4*60*1000);return()=>window.clearInterval(timer);},[recordJob]);
  useEffect(()=>{setRecordJob(null);setReported(new Set());setSaveBusy(null);},[user?.id]);
  const apply=()=>setParams({q:term.trim(),location:place.trim(),type:kind,company:companyTerm.trim(),domain:domainTerm.trim(),mode:workMode,page:'1'});
  const pageTo=(next:number)=>setParams({q,location,type,company,domain,mode,page:String(next)});
  return <>{!embedded&&<SEO title="Current jobs and internships" description="Browse recently imported official employer openings."/>}<Container className={embedded?'p-0 space-y-6 max-w-none':'py-12 space-y-6 max-w-5xl'}>
    <header className="space-y-3"><p className="text-xs font-bold uppercase tracking-wider text-primary">Official employer listings</p><h1 className="text-3xl md:text-4xl font-extrabold">{embedded?'Browse current official jobs':'Find your next opportunity'}</h1><p className="text-sm text-text-secondary-light dark:text-text-secondary-dark">Browse active Greenhouse and Lever listings from configured employer boards. Apply on the employer's official website, then record submissions in your dashboard. Check eligibility, pay and availability before applying. No job or placement guarantee.</p></header>
    {!embedded&&<AutomationUpgrade compact/>}
    {freshness && <Card className="p-4 grid sm:grid-cols-[1fr_auto] gap-3 items-start"><div className="space-y-1"><h2 className="font-semibold text-sm">Feed freshness</h2><p className="text-sm">{freshness.sourceCount} configured source{freshness.sourceCount===1?'':'s'} · {freshness.freshCount} fresh · {freshness.staleCount} stale · {freshness.failedCount} failed</p><p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Last successful refresh: {timestamp(freshness.lastSuccessAt)} · Next scheduled refresh: {timestamp(freshness.nextRefreshAt)}</p>{(freshness.failedCount>0||freshness.staleCount>0)&&<p className="text-xs text-amber-700 dark:text-amber-300">Some feeds may be delayed. Confirm the role on the employer site.</p>}</div><Button variant="outline" size="sm" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>Refresh listings</Button></Card>}
    <form className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3" onSubmit={e=>{e.preventDefault();apply();}}>
      <label className="text-sm">Role or skills<input className={field} value={term} onChange={e=>setTerm(e.target.value)} maxLength={120} placeholder="Engineering, React…"/></label>
      <label className="text-sm">Location<input className={field} value={place} onChange={e=>setPlace(e.target.value)} maxLength={100} placeholder="India, Bengaluru…"/></label>
      <label className="text-sm">Type<select className={field} value={kind} onChange={e=>setKind(e.target.value)}><option value="">All types</option><option value="INTERNSHIP">Internship</option><option value="FULL_TIME">Full-time</option><option value="PART_TIME">Part-time</option><option value="CONTRACT">Contract</option><option value="FREELANCE">Freelance</option></select></label>
      <label className="text-sm">Company<input className={field} maxLength={100} value={companyTerm} onChange={e=>setCompanyTerm(e.target.value)} placeholder="Employer name"/></label>
      <label className="text-sm">Industry / domain<input className={field} maxLength={100} value={domainTerm} onChange={e=>setDomainTerm(e.target.value)} placeholder="Software, Fintech…"/></label>
      <label className="text-sm">Work mode<select className={field} value={workMode} onChange={e=>setWorkMode(e.target.value)}><option value="">All modes</option><option value="REMOTE">Remote</option><option value="HYBRID">Hybrid</option><option value="ONSITE">On-site</option></select></label><Button type="submit" disabled={loading}>Search jobs</Button>
    </form>
    {candidate&&<p className="text-sm"><Link to={embedded?'/dashboard/manual#saved-jobs':'/dashboard#saved-jobs'} className="text-primary font-semibold underline">View saved jobs & follow-ups ↗</Link>{saveError&&<span role="alert" className="block text-red-600">{saveError}</span>}</p>}
    {loading&&jobs.length===0?<p role="status">Loading live job listings…</p>:error?<div><p role="alert">{error}</p><Button variant="outline" onClick={()=>setRefresh(n=>n+1)}>Retry</Button></div>:<>
      <p role="status" className="text-sm font-semibold">{total} recent {total===1?'listing':'listings'}{loading?" · Refreshing…":""}</p>
      {!jobs.length&&<Card className="p-8"><p>No current matches. Try fewer filters or check again after fresh employer sources are imported.</p></Card>}
      <div className="space-y-3">{jobs.map(j=>{const link=safeEmployerLink(j.applyUrl);
        return <Card key={j.id} className="p-5 space-y-3"><h2 className="text-lg font-bold">{j.title}</h2><p className="text-sm">{j.company.name}{j.company.industry?' · '+j.company.industry:''} · {j.location||'Location not listed'} · {j.employmentType.replaceAll('_',' ')} · {j.remoteMode}</p><p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Source: {j.sourceName} · last seen {timestamp(j.lastSeenAt||j.updatedAt)}</p><details className="text-sm"><summary className="cursor-pointer font-semibold text-primary">Role details preview</summary><p className="mt-2 whitespace-pre-line break-words leading-relaxed">{j.description||'Role-specific description unavailable. Open the original employer listing for details.'}{j.description&&j.description.length>=1600?'…':''}</p>{j.description&&<p className="mt-2 text-xs text-text-secondary-light dark:text-text-secondary-dark">Preview only. Open the original employer listing for complete requirements and terms.</p>}</details>
          <div className="flex flex-wrap gap-3 items-center">{link?<a className="inline-flex rounded-lg px-4 py-2 text-sm font-semibold bg-primary text-white focus:outline-none focus:ring-2 focus:ring-primary" href={link} target="_blank" rel="noopener noreferrer">Apply manually ↗</a>:<span className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Official application link unavailable.</span>}
            {candidate&&<Link to={`/dashboard/manual/${j.id}`} className="text-sm font-semibold text-primary underline">{j.description?'View role details & ATS':'View official listing details'} →</Link>}
            {candidate?(reported.has(j.id)?<span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Application recorded · <Link to="/dashboard" className="underline">View dashboard</Link></span>:<Button variant="outline" size="sm" onClick={()=>setRecordJob(j)}>Record already submitted</Button>):initialized&&!user?<Link className="text-sm font-semibold text-primary underline" to="/login" state={{from:{pathname:route.pathname+route.search}}}>Sign in to record submission</Link>:null}</div>
          {candidate&&<Button variant="outline" size="sm" disabled={saveLoading||Boolean(saveBusy)||Boolean(saveError)||loading} aria-pressed={saved.has(j.id)} onClick={()=>toggleSaved(j.id)}>{saveBusy===j.id?'Updating…':saved.has(j.id)?'★ Saved — Unsave':'☆ Save for later'}</Button>}
          <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Opening an employer form or saving a listing does not mark an application as submitted.</p>
          {candidate&&recordJob?.id===j.id&&<ManualApplicationForm job={j} onCancel={()=>setRecordJob(null)} onSaved={()=>{setReported(prev=>new Set(prev).add(j.id));setRecordJob(null);onChanged?.();}}/>}
        </Card>;})}</div>
      <div className="flex justify-between items-center"><Button variant="outline" disabled={page<=1} onClick={()=>pageTo(page-1)}>Previous</Button><span className="text-sm">Page {page} of {Math.max(1,Math.ceil(total/20))}</span><Button variant="outline" disabled={page*20>=total} onClick={()=>pageTo(page+1)}>Next</Button></div>
    </>}
    <p className="text-sm"><Link to="/dashboard/automation" className="text-primary underline">Configure your application agent</Link> to prepare matching roles privately.</p></Container></>;
}
