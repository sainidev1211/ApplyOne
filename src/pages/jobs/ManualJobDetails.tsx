import {useEffect,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {SEO} from '@/components/shared/SEO';
import ManualApplicationForm,{safeEmployerLink} from '@/components/shared/ManualApplicationForm';
import {liveJobsApi,type LiveJobDetail} from '@/services/api/apiClient';
export default function ManualJobDetails(){
  const {jobId}=useParams();const [data,setData]=useState<{id:string;job?:LiveJobDetail;error?:string}|null>(null);
  const [report,setReport]=useState(false),[reported,setReported]=useState(false);
  useEffect(()=>{let live=true;if(!jobId)return;liveJobsApi.detail(jobId).then(job=>{if(live)setData({id:jobId,job});}).catch(()=>{if(live)setData({id:jobId,error:'This current official employer listing is unavailable or stale.'});});return()=>{live=false;};},[jobId]);
  const current=data?.id===jobId?data:null,job=current?.job,link=safeEmployerLink(job?.applyUrl);
  return <div className="max-w-4xl mx-auto space-y-5 pb-12 text-left"><SEO title="Official employer job" description="Read the genuine employer listing and apply manually."/><Link to="/dashboard/manual" className="text-primary font-semibold text-sm underline">← Back to Manual Apply</Link>
    {!current?<p role="status">Loading current official description…</p>:!job?<Card className="p-5"><p role="alert">{current.error}</p><Link to="/dashboard/manual" className="text-primary underline">Browse fresh listings</Link></Card>:<>
      <Card className="p-6 space-y-4"><p className="text-xs font-bold uppercase tracking-widest text-primary">Official employer listing · {job.sourceName}</p><h1 className="text-3xl font-extrabold break-words">{job.title}</h1><p className="font-semibold">{job.company.name}</p><p className="text-sm">{job.location||'Location not listed'} · {job.employmentType.replaceAll('_',' ')} · {job.remoteMode}</p><p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Source refreshed {new Date(job.sourceRefreshedAt).toLocaleString()}</p>
      <div className="flex flex-wrap gap-3 items-center">{link&&<a href={link} target="_blank" rel="noopener noreferrer" className="bg-primary text-white px-4 py-2 rounded-xl font-semibold text-sm">Apply on employer site ↗</a>}{job.descriptionAvailable&&<Link to={'/dashboard/ats-checker?jobId='+encodeURIComponent(job.id)} className="border rounded-xl px-4 py-2 font-semibold text-sm">Compare my resume with this real JD</Link>}<Button variant="outline" size="sm" onClick={()=>setReport(v=>!v)} disabled={reported}>{reported?'Application recorded':'Record already submitted'}</Button></div><p className="text-xs">ApplyOne does not submit this application for you. You must complete the employer’s form.</p>{report&&<ManualApplicationForm job={job} onCancel={()=>setReport(false)} onSaved={()=>{setReport(false);setReported(true);}}/>}</Card>
      <Card className="p-6 space-y-4"><h2 className="text-xl font-bold">Role details from employer</h2>{job.description?<><p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Role-specific text extracted from this exact employer posting; repeated company background may be omitted. {job.descriptionTruncated?'Preview limited to 12,000 characters; see the employer for the complete description.':'No generated requirements. The original employer posting remains the definitive source.'}</p><p className="text-sm leading-relaxed whitespace-pre-line break-words">{job.description}</p></>:<p className="text-sm font-semibold">Role-specific description unavailable. Read the official employer page. No job-specific score or inferred requirements will be generated.</p>}{link&&<a href={link} target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline font-semibold">View original employer listing ↗</a>}</Card>
    </>}
  </div>;
}
