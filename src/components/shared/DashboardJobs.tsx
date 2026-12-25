import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { safeEmployerLink } from '@/components/shared/ManualApplicationForm';
import { liveJobsApi, savedJobsApi, type LiveJob, type LiveJobFreshness } from '@/services/api/apiClient';
import { useAuthStore } from '@/store/authStore';

type Filter = 'all' | 'internships' | 'fulltime' | 'remote';
const filters: {id:Filter;label:string;type:string;mode:string}[] = [
  {id:'all',label:'All jobs',type:'',mode:''},
  {id:'internships',label:'Internships',type:'INTERNSHIP',mode:''},
  {id:'fulltime',label:'Full-time',type:'FULL_TIME',mode:''},
  {id:'remote',label:'Remote',type:'',mode:'REMOTE'},
];
const EMPTY_JOBS:LiveJob[]=[];
const EMPTY_SAVED=new Set<string>();
const field='w-full rounded-xl border border-border-light dark:border-border-dark bg-white dark:bg-slate-950/40 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary';
const stamp=(value:string|null|undefined)=>value?new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'Not yet refreshed';
const excerpt=(s:string|null)=>s?.replace(/\s+/g,' ').trim().slice(0,180)||'Description unavailable from the employer. Open the official listing.';
export default function DashboardJobs({onSavedChange}:{onSavedChange:()=>void}){
  const {user,profile}=useAuthStore();
  const candidate=Boolean(user&&profile?.role?.toUpperCase()==='USER');
  const [filter,setFilter]=useState<Filter>('all'),[draft,setDraft]=useState(''),[placeDraft,setPlaceDraft]=useState('');
  const [query,setQuery]=useState(''),[place,setPlace]=useState(''),[refresh,setRefresh]=useState(0);
  type JobResponse={key:string;jobs:LiveJob[];total:number|null;freshness?:LiveJobFreshness;error:string};
  type SaveResponse={key:string;ids:Set<string>;error:string};
  const [response,setResponse]=useState<JobResponse|null>(null);
  const [watch,setWatch]=useState<SaveResponse|null>(null);
  const [busy,setBusy]=useState<string|null>(null);
  const active=filters.find(f=>f.id===filter)!;
  const requestKey=JSON.stringify([candidate,user?.id,query,place,active.type,active.mode,refresh]);
  const current=response?.key===requestKey?response:null;
  const jobs=current?.jobs||EMPTY_JOBS, total=current?.total??null, freshness=current?.freshness;
  const loading=candidate&&!current, error=current?.error||'';
  const currentWatch=watch?.key===requestKey?watch:null;
  const saved=currentWatch?.ids||EMPTY_SAVED, saveError=currentWatch?.error||'';
  const saveLoading=Boolean(jobs.length&&!currentWatch);
  useEffect(()=>{
    if(!candidate)return;
    let alive=true;
    liveJobsApi.search(query,place,active.type,1,{mode:active.mode}).then(r=>{
      if(alive)setResponse({key:requestKey,jobs:r.items.slice(0,6),total:r.total,freshness:r.freshness,error:''});
    }).catch(()=>{if(alive)setResponse({key:requestKey,jobs:[],total:null,error:'Could not load current jobs. Retry to reconnect to the feed.'});});
    return()=>{alive=false;};
  },[candidate,requestKey,query,place,active.type,active.mode]);
  useEffect(()=>{
    if(!candidate||!jobs.length)return;
    let alive=true;
    savedJobsApi.contains(jobs.map(j=>j.id)).then(r=>{if(alive)setWatch({key:requestKey,ids:new Set(r.jobIds),error:''});}).catch(()=>{if(alive)setWatch({key:requestKey,ids:new Set(),error:'Watchlist status unavailable. Refresh jobs to try again.'});});
    return()=>{alive=false;};
  },[candidate,requestKey,jobs]);
  async function toggle(j:LiveJob){
    const account=user?.id;
    setBusy(j.id);
    const sameOwner=()=>useAuthStore.getState().user?.id===account;
    try{
      const result=await(saved.has(j.id)?savedJobsApi.remove(j.id):savedJobsApi.save(j.id));
      if(sameOwner()){
        setWatch(prev=>{if(prev?.key!==requestKey)return prev;const next=new Set(prev.ids);if(result.saved)next.add(j.id);else next.delete(j.id);return {key:requestKey,ids:next,error:''};});
        onSavedChange();
      }
    }catch(e){if(sameOwner())setWatch(prev=>prev?.key===requestKey?{...prev,error:e instanceof Error?e.message:'Could not update the watchlist'}:prev);}
    finally{if(sameOwner())setBusy(null);}
  }
  if(!candidate)return null;
  const directory='/dashboard/manual?'+new URLSearchParams({q:query,location:place,type:active.type,mode:active.mode,page:'1'}).toString();
  return <section id="jobs" aria-labelledby="dashboard-jobs-heading" className="space-y-4">
    <Card className="overflow-hidden p-0">
      <div className="relative border-b border-border-light dark:border-border-dark bg-gradient-to-br from-primary/10 via-transparent to-indigo-500/5 p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <span className="inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">Official employer feed</span>
            <h2 id="dashboard-jobs-heading" className="text-2xl sm:text-3xl font-extrabold tracking-tight">Find your next opportunity</h2>
            <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark leading-relaxed">Explore current roles, open the employer’s real application page, and save promising jobs for later.</p>
          </div>
          <Link to={directory} className="inline-flex items-center gap-2 rounded-xl bg-primary text-white px-4 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-primary">Explore all listings <span aria-hidden="true">↗</span></Link>
        </div>
        <div className="mt-5 flex flex-wrap gap-4 items-center">
          <div className="rounded-xl border border-border-light dark:border-border-dark bg-white/70 dark:bg-slate-900/70 px-4 py-3 min-w-[116px]"><span className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Matching listings</span><p className="text-2xl font-extrabold tabular-nums">{total===null?'—':total.toLocaleString()}</p></div>
          <div className="rounded-xl border border-border-light dark:border-border-dark bg-white/70 dark:bg-slate-900/70 px-4 py-3 min-w-[116px]"><span className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Fresh employer sources</span><p className="text-2xl font-extrabold tabular-nums">{freshness?freshness.freshCount+' / '+freshness.sourceCount:'—'}</p></div>
          <div className="grow text-xs text-text-secondary-light dark:text-text-secondary-dark"><p>Last source refresh: {stamp(freshness?.lastSuccessAt)}</p>{freshness&&(freshness.failedCount>0||freshness.staleCount>0)&&<p className="mt-1 text-amber-700 dark:text-amber-300">Some employer feeds are delayed.</p>}</div>
        </div>
      </div>
      <div className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap gap-2" aria-label="Job type filters">{filters.map(f=><button type="button" aria-pressed={filter===f.id} key={f.id} onClick={()=>setFilter(f.id)} className={'rounded-full px-4 py-2 text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-primary '+(filter===f.id?'bg-primary text-white':'border border-border-light dark:border-border-dark hover:bg-primary/10')}>{f.label}</button>)}</div>
        <form onSubmit={e=>{e.preventDefault();setQuery(draft.trim());setPlace(placeDraft.trim());}} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
          <label className="text-xs font-semibold space-y-1"><span>Role or skill</span><input maxLength={120} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Software engineer, AI, React..." className={field}/></label>
          <label className="text-xs font-semibold space-y-1"><span>Location</span><input maxLength={100} value={placeDraft} onChange={e=>setPlaceDraft(e.target.value)} placeholder="Bengaluru, remote..." className={field}/></label>
          <Button type="submit" disabled={loading}>Search jobs</Button>
        </form>
        {error?<div role="alert" className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/25 p-4 text-sm text-red-700 dark:text-red-300">{error} <Button size="sm" variant="outline" onClick={()=>setRefresh(n=>n+1)}>Retry</Button></div>:loading?<p role="status" className="text-sm text-text-secondary-light dark:text-text-secondary-dark py-6">Loading your current job feed…</p>:<>
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold" role="status">Showing {jobs.length} of {total} matching listings</p><Button size="sm" variant="outline" onClick={()=>setRefresh(n=>n+1)}>Refresh listings</Button></div>
          {saveError&&<p role="alert" className="text-sm text-red-600 dark:text-red-300">{saveError}</p>}
          {jobs.length?<div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">{jobs.map(j=>{const url=safeEmployerLink(j.applyUrl);return <article key={j.id} className="min-w-0 flex flex-col rounded-2xl border border-border-light dark:border-border-dark bg-white dark:bg-slate-900/40 p-4 space-y-3 hover:border-primary/50 transition-colors">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-primary/10 text-primary px-2.5 py-1 text-xs font-semibold">{j.employmentType.replaceAll('_',' ')}</span><span className="text-xs text-text-secondary-light dark:text-text-secondary-dark">{j.remoteMode}</span></div>
            <div><h3 className="font-bold leading-snug break-words">{j.title}</h3><p className="mt-1 text-sm font-medium">{j.company.name}</p><p className="text-xs text-text-secondary-light dark:text-text-secondary-dark break-words">{j.location||'Location not listed'}</p></div>
            <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark leading-relaxed line-clamp-3">{excerpt(j.description)}</p>
            <div className="flex-1"/>
            <p className="text-[11px] text-text-secondary-light dark:text-text-secondary-dark">{j.sourceName} · {stamp(j.lastSeenAt||j.updatedAt)}</p>
            <div className="flex flex-wrap gap-2"><Link to={`/dashboard/manual/${j.id}`} className="text-xs text-primary font-semibold underline" >{j.description?'Role details →':'Listing details →'}</Link>{url?<a className="rounded-lg bg-primary text-white px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary" href={url} target="_blank" rel="noopener noreferrer">Apply on employer site ↗</a>:<span className="text-xs">Employer link unavailable</span>}
              <Button variant="outline" size="sm" disabled={saveLoading||!!busy||!!saveError} aria-pressed={saved.has(j.id)} onClick={()=>toggle(j)}>{busy===j.id?'Updating…':saved.has(j.id)?'★ Saved':'☆ Save'}</Button></div>
            </article>})}</div>:<div className="rounded-xl border border-dashed border-border-light dark:border-border-dark p-5"><p className="font-semibold">No recent matches</p><p className="text-sm">Try a broader role, location or filter.</p><Button variant="outline" size="sm" onClick={()=>{setDraft('');setPlaceDraft('');setQuery('');setPlace('');setFilter('all');}}>Clear filters</Button></div>}
          <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Only recent official listings are shown. Opening a form or saving a job does not count as a submission.</p>
        </>}
      </div>
    </Card>
  </section>;
}
