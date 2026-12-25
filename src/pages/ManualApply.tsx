import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {SEO} from '@/components/shared/SEO';
import AutomationUpgrade from '@/components/shared/AutomationUpgrade';
import {Card} from '@/components/ui/Card';
import JobsDirectory from '@/pages/jobs/JobsDirectory';
import VerifiedActivity from '@/components/shared/VerifiedActivity';
import SavedJobsWatchlist from '@/components/shared/SavedJobsWatchlist';
import {usersApi,type AgentActivitySummary} from '@/services/api/apiClient';
export default function ManualApply(){
  const [activity,setActivity]=useState<AgentActivitySummary>();
  const [error,setError]=useState(''),[revision,setRevision]=useState(0);
  const refresh=()=>setRevision(n=>n+1);
  useEffect(()=>{let active=true;usersApi.getDashboard(true).then(d=>{if(active){setActivity(d.agentActivity);setError('');}}).catch(()=>{if(active)setError('Manual activity could not load. Refresh to retry.');});return()=>{active=false;};},[revision]);
  return <div className="max-w-6xl mx-auto space-y-8 pb-12 text-left"><SEO title="Manual Apply" description="Browse genuine employer roles and track your own submissions."/>
    <Card className="p-6 bg-gradient-to-br from-primary/10 to-transparent"><div className="flex flex-wrap justify-between gap-4 items-start"><div><p className="text-xs font-bold uppercase tracking-widest text-primary">Independent career search</p><h1 className="text-3xl font-extrabold mt-1">Manual Apply</h1><p className="text-sm mt-2 text-text-secondary-light dark:text-text-secondary-dark max-w-xl">Find genuine open roles, read the employer's actual role details, apply directly, and record your own activity. Automation is a separate preparation workspace.</p></div><Link to="/dashboard/automation" className="rounded-xl border border-primary text-primary px-4 py-2 font-semibold text-sm">Open Automation →</Link></div><div className="mt-5 flex flex-wrap gap-2"><a href="#manual-jobs" className="rounded-xl bg-primary text-white px-4 py-2 text-sm font-bold">Browse jobs ↓</a><a href="#manual-history" className="rounded-xl border px-4 py-2 text-sm font-semibold">My manual applications ↓</a><a href="#saved-jobs" className="rounded-xl border px-4 py-2 text-sm font-semibold">Saved jobs ↓</a></div></Card>
    <AutomationUpgrade/>
    <section id="manual-jobs"><JobsDirectory embedded onChanged={refresh}/></section>
    <section id="manual-history">{error?<div role="alert" className="text-red-600 text-sm">{error} <button type="button" className="underline" onClick={refresh}>Retry</button></div>:!activity?<p role="status" className="text-sm">Loading your manual applications…</p>:<VerifiedActivity summary={activity} scope="manual" onRefresh={refresh}/>}</section>
    <SavedJobsWatchlist key={revision}/>
  </div>;
}
