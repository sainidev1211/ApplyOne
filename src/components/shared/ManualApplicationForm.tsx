import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { agentApi, type LiveJob } from '@/services/api/apiClient';

const field = 'block w-full mt-1 border border-border-light dark:border-border-dark rounded-lg px-3 py-2 bg-transparent text-sm';
function localDateTime() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0,16);
}
export function safeEmployerLink(value?: string | null) {
  try {
    const url = new URL(value || '');
    return url.protocol === 'https:' && !url.username && !url.password &&
      ['jobs.lever.co','job-boards.greenhouse.io','boards.greenhouse.io'].includes(url.hostname) ? url.href : null;
  } catch { return null; }
}
export default function ManualApplicationForm({ job, onCancel, onSaved }: {
  job?: LiveJob;
  onCancel: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const [company, setCompany] = useState(job?.company.name || '');
  const [title, setTitle] = useState(job?.title || '');
  const [location, setLocation] = useState(job?.location || '');
  const [url, setUrl] = useState(job?.applyUrl || '');
  const [appliedAt, setAppliedAt] = useState(localDateTime);
  const [notes, setNotes] = useState('');
  const [receipt, setReceipt] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !confirmed) return;
    setError('');
    if (!job && (!company.trim() || !title.trim())) {setError('Enter the company and role.');return;}
    if (!job && url.trim() && !safeEmployerLink(url)) {setError('Use an HTTPS official Greenhouse or Lever listing, or leave the optional link blank.');return;}
    const date = new Date(appliedAt);
    if (!appliedAt || Number.isNaN(date.getTime()) || date.getTime() > Date.now()) {setError('Enter a valid application date and time that is not in the future.');return;}
    setBusy(true);
    try {
      await agentApi.manual({
        ...(job ? {jobId:job.id} : {company:company.trim(),title:title.trim(),location:location.trim() || undefined,applicationUrl:url.trim() || undefined}),
        appliedAt:date.toISOString(), notes:notes.trim()||undefined, receipt:receipt.trim()||undefined, confirmed:true,
      });
      await onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not record your application.'); }
    finally { setBusy(false); }
  };
  return <form onSubmit={submit} className="space-y-4 rounded-xl border border-border-light dark:border-border-dark p-4 bg-bg-alt-light dark:bg-bg-alt-dark">
    <div><h3 className="font-bold">Record an application you submitted</h3><p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-1">This creates a self-reported dashboard entry. It does not send an application to the employer or verify your claim.</p></div>
    {job ? <p className="text-sm font-semibold">{job.company.name} · {job.title}</p> : <>
      <div className="grid sm:grid-cols-2 gap-3"><label className="text-sm">Company<input className={field} required maxLength={150} value={company} onChange={e=>setCompany(e.target.value)} /></label><label className="text-sm">Role<input className={field} required maxLength={200} value={title} onChange={e=>setTitle(e.target.value)} /></label></div>
      <div className="grid sm:grid-cols-2 gap-3"><label className="text-sm">Location (optional)<input className={field} maxLength={150} value={location} onChange={e=>setLocation(e.target.value)} /></label><label className="text-sm">Official ATS listing URL (optional)<input className={field} type="url" maxLength={1000} placeholder="https://jobs.lever.co/…" value={url} onChange={e=>setUrl(e.target.value)} /></label></div>
    </>}
    <label className="text-sm">Application date and time<input className={field} type="datetime-local" required max={localDateTime()} value={appliedAt} onChange={e=>setAppliedAt(e.target.value)} /></label>
    <label className="text-sm block">Notes (optional)<textarea className={field} maxLength={500} rows={3} placeholder="E.g. followed employer's form instructions" value={notes} onChange={e=>setNotes(e.target.value)}/></label>
    <label className="text-sm block">Confirmation reference (optional, self-reported)<input className={field} maxLength={300} value={receipt} onChange={e=>setReceipt(e.target.value)} placeholder="Reference only; no passwords, OTPs or private files"/></label>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>I confirm I submitted this application myself. I understand this is not an independently verified submission.</span></label>
    {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    <div className="flex flex-wrap gap-2"><Button type="submit" loading={busy} disabled={!confirmed}>Save self-reported application</Button><Button variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button></div>
  </form>;
}
