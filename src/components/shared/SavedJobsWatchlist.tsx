import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { safeEmployerLink } from '@/components/shared/ManualApplicationForm';
import { savedJobsApi, type SavedJob } from '@/services/api/apiClient';
import { useAuthStore } from '@/store/authStore';

const labels = {OPEN:'Open listing',CLOSED:'Closed listing',STALE:'Refresh overdue',NO_LONGER_AVAILABLE:'No longer available'};
const dateTime=(value?:string|null)=>value?new Date(value).toLocaleString():'Not available';
const errorText=(e:unknown)=>e instanceof Error?e.message:'Watchlist request failed.';
const inputClass='block w-full mt-1 rounded-lg border border-border-light dark:border-border-dark bg-transparent px-3 py-2 text-sm';

function WatchItem({item, refresh, remove}: {item:SavedJob;refresh:()=>void;remove:(id:string)=>Promise<void>}) {
  const [editing,setEditing]=useState(false),[notes,setNotes]=useState(item.notes),[date,setDate]=useState(item.followUpDate||'');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const applyLink=item.status==='OPEN'?safeEmployerLink(item.applyUrl):null;
  async function update(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await savedJobsApi.edit(item.jobId,{notes,followUpDate:date||null});setEditing(false);refresh();}catch(e){setError(errorText(e));}finally{setBusy(false);}}
  async function unsave(){setBusy(true);setError('');try{await remove(item.jobId);}catch(e){setError(errorText(e));}finally{setBusy(false);}}
  return <Card className="p-4 space-y-3">
    <div className="flex flex-wrap gap-2 items-start justify-between"><h3 className="text-base font-bold">{item.title}</h3><span className={'rounded-full px-3 py-1 text-xs font-semibold '+(item.status==='OPEN'?'bg-emerald-100 text-emerald-800':item.status==='STALE'?'bg-amber-100 text-amber-800':'bg-slate-100 text-slate-700')}>{labels[item.status]}</span></div>
    <p className="text-sm">{item.company} · {item.location||'Location not listed'} · {item.employmentType?.replaceAll('_',' ')} · {item.remoteMode}</p>
    <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">{item.sourceName} · Source refreshed {dateTime(item.lastSourceRefresh)} · Last seen {dateTime(item.lastSeenAt)}</p>
    {item.followUpDate&&<p className={'text-sm '+(item.due?'font-semibold text-amber-700 dark:text-amber-300':'')}>{item.due?'Follow-up due: ':'Follow up: '}{item.followUpDate} (UTC date)</p>}
    {item.notes&&<p className="text-sm whitespace-pre-wrap break-words">{item.notes}</p>}
    {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
    {!editing?<div className="flex flex-wrap gap-2 items-center">{applyLink&&<a href={applyLink} target="_blank" rel="noopener noreferrer" className="text-sm text-primary font-semibold underline px-2 py-1">Open official employer form ↗</a>}<Button variant="outline" size="sm" disabled={busy} onClick={()=>{setNotes(item.notes);setDate(item.followUpDate||'');setEditing(true);}}>Edit follow-up</Button><Button variant="outline" size="sm" disabled={busy} onClick={unsave}>{busy?'Removing…':'Unsave'}</Button></div>:<form className="space-y-3" onSubmit={update}><label className="text-sm">Follow-up date (optional, UTC date)<input type="date" value={date} onChange={e=>setDate(e.target.value)} className={inputClass}/></label><label className="text-sm">Private notes<textarea className={inputClass} maxLength={500} rows={3} value={notes} onChange={e=>setNotes(e.target.value)}/></label><div className="flex gap-2"><Button type="submit" size="sm" disabled={busy}>{busy?'Saving…':'Save follow-up'}</Button><Button variant="outline" size="sm" disabled={busy} onClick={()=>setEditing(false)}>Cancel</Button></div></form>}
  </Card>
}
export default function SavedJobsWatchlist(){
  const {user,profile}=useAuthStore(),candidate=Boolean(user&&profile?.role?.toUpperCase()==='USER');
  const [page,setPage]=useState(1),[limit,setLimit]=useState(50),[total,setTotal]=useState(0),[rows,setRows]=useState<SavedJob[]>([]);
  const [refresh,setRefresh]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState('');
  useEffect(()=>{setPage(1);setRows([]);setTotal(0);},[user?.id]);
  useEffect(()=>{let active=true;if(!candidate)return;setLoading(true);setError('');savedJobsApi.list(page).then(r=>{if(active){setRows(r.items);setTotal(r.total);setLimit(r.limit);if(!r.items.length&&page>1)setPage(Math.max(1,page-1));}}).catch(e=>{if(active){setError(errorText(e));setRows([]);}}).finally(()=>active&&setLoading(false));return()=>{active=false;};},[candidate,user?.id,page,refresh]);
  if(!candidate)return null;
  const refreshList=()=>setRefresh(n=>n+1);
  return <section aria-label="Saved jobs watchlist" className="space-y-3" id="saved-jobs"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-bold">Saved jobs & follow-ups</h2><p className="text-sm text-text-secondary-light dark:text-text-secondary-dark">Private bookmarks, not applications. Follow-up dates are dashboard reminders only; no employer messages are sent.</p></div><Button variant="outline" size="sm" onClick={refreshList} disabled={loading}>Refresh watchlist</Button></div>
    {loading?<p role="status" className="text-sm">Checking your saved listings…</p>:error?<p role="alert" className="text-sm text-red-600">{error}</p>:<>
      <p className="text-sm font-semibold">{total} saved · {rows.filter(r=>r.due).length} follow-up due on this page</p>
      {!rows.length?<Card className="p-4"><p className="text-sm">No jobs saved yet. <Link to="/jobs" className="text-primary font-semibold underline">Browse official listings</Link></p></Card>:<div className="space-y-3">{rows.map(item=><WatchItem key={item.jobId} item={item} refresh={refreshList} remove={async id=>{await savedJobsApi.remove(id);refreshList();}}/>)}</div>}
      {total>limit&&<div className="flex items-center justify-between"><Button size="sm" variant="outline" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</Button><span className="text-sm">Page {page} of {Math.ceil(total/limit)}</span><Button size="sm" variant="outline" disabled={page*limit>=total} onClick={()=>setPage(p=>p+1)}>Next</Button></div>}
    </>}
  </section>
}
