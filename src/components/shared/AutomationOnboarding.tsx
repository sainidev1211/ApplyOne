import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {ClipboardCheck,Clock3,FileText,ListChecks,Search,ShieldCheck,UserRound} from 'lucide-react';
import {Card} from '@/components/ui/Card';
import {Button} from '@/components/ui/Button';
import {ROUTES} from '@/config/appConfig';
import {paymentsApi,resumeApi,usersApi,type AgentState} from '@/services/api/apiClient';
import {previewTiers,dailyCost} from '@/config/pricing';

const steps=[
  {number:'01',icon:UserRound,title:'Set up your profile',description:'Add your confirmed contact details, upload your résumé and tell us which roles, skills and locations are right for you.'},
  {number:'02',icon:Search,title:'Find real opportunities',description:'We search current official employer listings and compare your confirmed skills with real job descriptions.'},
  {number:'03',icon:FileText,title:'Prepare a stronger application',description:'Review grounded role evidence, your résumé and a draft you can adapt truthfully. Use the ATS evaluator for JD alignment, not an employer score.'},
  {number:'04',icon:ShieldCheck,title:'Review and apply',description:'You approve the next step. Use supported form assistance or finish on the official employer form. Direct submission needs a configured, authorized employer channel.'},
  {number:'05',icon:ListChecks,title:'Track your progress',description:'Keep preparations, personal reports and any independently verified employer receipts organized, without counting a draft as a submission.'},
];
type Readiness={profile:boolean|null;resume:boolean|null};
const readinessText=(value:boolean|null)=>value===null?'Check needed':value?'Ready':'Action needed';
const readinessClass=(value:boolean|null)=>value===true?'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40':value===false?'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40':'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800';
function ReadinessItem({title,description,value,href,action}:{title:string;description:string;value:boolean|null;href?:string;action?:()=>void}){
  return <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-between border border-border-light dark:border-border-dark rounded-xl p-3"><div><p className="font-semibold text-sm">{title}</p><p className="text-xs text-text-secondary-light dark:text-text-secondary-dark mt-1">{description}</p></div><div className="flex flex-wrap items-center gap-2 shrink-0"><span className={"rounded-full px-2.5 py-1 text-xs font-semibold "+readinessClass(value)}>{readinessText(value)}</span>{value!==true&&(href?<Link to={href} className="text-xs font-semibold text-primary underline">Update →</Link>:action?<button className="text-xs font-semibold text-primary underline" onClick={action}>Review →</button>:null)}</div></div>
}
export function AutomationOnboarding({data,onJoin,onPause,workspaceOpen,busy}:{data:AgentState|null;onJoin:()=>void;onPause:()=>void;workspaceOpen:boolean;busy:boolean}){
  const [readiness,setReadiness]=useState<Readiness|null>(null);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{let alive=true;Promise.allSettled([usersApi.getProfile(),resumeApi.getAll()]).then(([p,r])=>{if(!alive)return;setReadiness({profile:p.status==='fulfilled'?Boolean(p.value.fullName?.trim()&&p.value.email?.trim()&&p.value.phone?.trim()):null,resume:r.status==='fulfilled'?r.value.some(x=>x.isDefault&&x.status==='ACTIVE'):null});});return()=>{alive=false;};},[revision]);
  const preferences=data?Boolean(data.settings.roles.length&&data.settings.skills.length&&data.settings.employmentTypes.length&&data.settings.remoteModes.length):null;
  const consent=data?data.settings.consent:null;
  const paid=data?.entitlement?.allowed===true;
  const enabled=Boolean(data?.settings.enabled&&data.settings.consent);
  return <div className="space-y-7">
    <Card className="relative overflow-hidden rounded-3xl border-primary/20 bg-slate-950 p-6 sm:p-9 text-white shadow-lg">

      <div className="relative grid md:grid-cols-[3fr_2fr] gap-7 items-center">
        <div className="space-y-4 min-w-0"><span className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/20 px-3 py-1.5 text-xs font-semibold">Premium automation</span>
          <h1 className="text-3xl sm:text-4xl xl:text-4xl font-semibold leading-tight tracking-tight">Less searching.<br/>More meaningful applications.</h1>
          <p className="max-w-xl text-sm sm:text-base leading-relaxed text-slate-200">ApplyOne helps you discover relevant jobs and internships, organize the repetitive steps, and prepare applications from genuine employer listings. You decide what gets submitted.</p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {paid ? <Button size="lg" onClick={onJoin} disabled={!data||busy} className="gap-2 bg-white text-slate-950 hover:bg-slate-100 border-white font-semibold">{enabled?'Open workspace':workspaceOpen?'Continue setup':'Set up automation'}</Button> : <a href="#automation-plans" onClick={e=>{e.preventDefault();document.getElementById('automation-plans')?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}} className="inline-flex rounded-lg bg-white text-slate-950 px-5 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary">View subscription plans</a>}
            <Link to={ROUTES.MANUAL_APPLY} className="inline-flex rounded-lg border border-white/30 px-4 py-3 text-sm font-semibold text-white hover:bg-white/10">Apply manually instead</Link>
          </div><p className="text-xs text-slate-300">Paid subscription required for automation. Manual application tools remain free.</p>
        </div>
        <div className="relative rounded-2xl border border-white/15 bg-white/10 p-5 space-y-4">
          <div className="flex justify-between items-center flex-wrap gap-2"><span className="text-xs font-bold uppercase tracking-widest text-cyan-200">My automation status</span><span className="px-3 py-1 rounded-full text-xs font-semibold bg-white/15">{!data?'Checking…':!paid?'Subscription required':data.workflow?.paused?'Globally paused':!data.workflow?'Status unavailable':enabled?'Enabled':'Paused / not enabled'}</span></div>
          <div className="grid grid-cols-2 gap-2"><div className="rounded-xl bg-black/20 p-3"><p className="text-xs text-slate-300">Matched & prepared today</p><p className="text-xl font-bold mt-1">{data?data.todayPrepared+' / '+data.settings.dailyLimit:'—'}</p></div><div className="rounded-xl bg-black/20 p-3"><p className="text-xs text-slate-300">Awaiting review</p><p className="text-xl font-bold mt-1">{data?data.tasks.filter(t=>t.method!=='MANUAL'&&t.state==='READY_FOR_REVIEW').length:'—'}</p></div></div>
          <p className="text-xs leading-relaxed text-slate-200"><ShieldCheck className="inline mr-1" aria-hidden="true" size={16}/>Preparation never counts as a verified submission. You can pause at any time.</p>
          {enabled&&<Button variant="outline" size="sm" disabled={busy} onClick={onPause} className="text-white border-white/30 hover:bg-white/10">Pause automation</Button>}
        </div>
      </div>
    </Card>
    <section aria-labelledby="automation-how-title" className="space-y-4"><div><p className="text-xs font-bold uppercase tracking-widest text-primary">From profile to progress</p><h2 id="automation-how-title" className="text-2xl sm:text-3xl font-semibold mt-1">How ApplyOne helps you apply</h2><p className="mt-2 text-sm text-text-secondary-light dark:text-text-secondary-dark">Five clear steps instead of repeating the same research and preparation manually.</p></div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">{steps.map(({number,title,description})=><Card key={number} className="p-4 flex flex-col gap-3"><div className="flex items-center justify-between"><span className="rounded-lg bg-bg-alt-light dark:bg-bg-alt-dark text-primary px-2 py-1 font-semibold">Step {number}</span></div><h3 className="text-base font-bold leading-snug">{title}</h3><p className="text-sm leading-relaxed text-text-secondary-light dark:text-text-secondary-dark">{description}</p></Card>)}</div>
    </section>
    <div className="grid lg:grid-cols-2 gap-4"><Card className="p-5 sm:p-6 space-y-4"><div><h2 className="text-xl font-semibold">A better-organized search</h2><p className="text-sm mt-1 text-text-secondary-light dark:text-text-secondary-dark">Reduce repeated effort, not your control.</p></div>{[{icon:Clock3,title:'Save research and preparation time',description:'Reuse confirmed preferences and organize opportunities in one place.'},{icon:Search,title:'Focus on relevant openings',description:'Prioritize matching, recent employer postings rather than sending identical applications everywhere.'},{icon:ClipboardCheck,title:'Review before you send',description:'Check role requirements and truthful evidence; no promise of an interview or job offer.'}].map(({icon:Icon,title,description})=><div key={title} className="flex items-start gap-3"><span className="rounded-lg p-2 bg-primary/10 text-primary"><Icon size={18} aria-hidden="true"/></span><div><p className="text-sm font-semibold">{title}</p><p className="text-xs mt-1 text-text-secondary-light dark:text-text-secondary-dark leading-relaxed">{description}</p></div></div>)}</Card>
      <Card className="p-5 sm:p-6 space-y-3"><div className="flex flex-wrap gap-2 justify-between items-start"><div><h2 className="text-xl font-semibold">Get ready in a few steps</h2><p className="text-xs mt-1 text-text-secondary-light dark:text-text-secondary-dark">Your status is checked from your actual account, résumé and saved agent settings.</p></div><Button variant="outline" size="sm" onClick={()=>setRevision(n=>n+1)}>Check again</Button></div>
        <ReadinessItem title="Confirmed contact details" description="Name, email and phone in your account." value={readiness?.profile??null} href={ROUTES.SETTINGS}/>
        <ReadinessItem title="Active default résumé" description="Upload a truthful PDF or Word résumé." value={readiness?.resume??null} href={ROUTES.DASHBOARD+'#resume'}/>
        <ReadinessItem title="Matching preferences" description="Choose roles, confirmed skills, work modes and employment types." value={preferences} action={onJoin}/>
        <ReadinessItem title="Consent to prepare" description="You choose whether the agent may prepare your queue." value={consent} action={onJoin}/>
        <Button className="w-full gap-2" disabled={!data||busy} onClick={onJoin}>{paid ? (enabled?'Manage saved settings':'Open setup') : 'View preferences & history'} </Button>
      </Card>
    </div>
    <section aria-label="Useful career tools" className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">{[
      {title:'Browse real jobs',detail:'Read full employer job descriptions.',href:ROUTES.MANUAL_APPLY},
      {title:'Resume evaluator',detail:'Compare your CV with a real JD.',href:ROUTES.ATS_CHECKER},
      {title:'Saved jobs',detail:'Bookmark roles and plan follow-ups.',href:ROUTES.MANUAL_APPLY+'#saved-jobs'},
      {title:'Manual tracker',detail:'Record and update your own applications.',href:ROUTES.MANUAL_APPLY+'#manual-history'},
    ].map(tool=><Link key={tool.title} to={tool.href} className="block rounded-xl border border-border-light dark:border-border-dark p-4 bg-white dark:bg-card-dark hover:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary"><p className="text-sm font-bold text-primary">{tool.title} ↗</p><p className="text-xs mt-1 text-text-secondary-light dark:text-text-secondary-dark">{tool.detail}</p></Link>)}</section>
  </div>;
}
export function AutomationPlans(){
  const [checkout,setCheckout]=useState<{enabled:boolean;mode:string;reason:string}|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{let alive=true;paymentsApi.checkoutConfig().then(x=>{if(alive)setCheckout(x);}).catch(()=>{if(alive)setFailed(true);});return()=>{alive=false;};},[]);
  const status=failed?'Checkout availability could not be checked. No purchase is available here.':!checkout?'Checking checkout availability…':checkout.enabled?'Sandbox checkout only. No real charge, subscription entitlement or automatic renewal.':'Live purchase is unavailable. Existing eligible paid subscriptions unlock automation; manual tools remain free.';
  return <section id="automation-plans" aria-labelledby="automation-plans-title" className="space-y-4 pt-4">
    <Card className="p-6 sm:p-8 space-y-4 bg-gradient-to-br from-primary/5 to-transparent"><div className="flex flex-wrap justify-between gap-4 items-start"><div><p className="text-xs font-bold uppercase tracking-widest text-primary">Subscription plans</p><h2 id="automation-plans-title" className="text-2xl sm:text-3xl font-semibold mt-1">Choose what suits your search</h2><p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-2 max-w-xl">Create an account and apply manually free of charge. Automation requires an active paid subscription. These are monthly automation plans; live purchase is not enabled yet.</p></div><Link to={ROUTES.SUBSCRIPTIONS} className="rounded-xl border border-primary px-4 py-2.5 text-primary text-sm font-bold">View billing & purchase status →</Link></div>
      <div role="status" className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-sm font-medium">{status}</div>
      <div className="grid md:grid-cols-3 gap-3">{previewTiers.map(tier=><article key={tier.id} className="rounded-2xl border border-border-light dark:border-border-dark bg-white dark:bg-card-dark p-5 flex flex-col gap-4"><div><h3 className="font-bold text-lg">{tier.name}</h3><p className="mt-1 text-xs text-text-secondary-light dark:text-text-secondary-dark">Monthly automation plan</p></div><div><span className="text-4xl font-semibold">₹{tier.monthlyPrice}</span><span className="text-sm"> / month</span><p className="text-sm text-primary font-semibold mt-1">≈ ₹{dailyCost(tier.monthlyPrice)} per day</p><p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Price ÷ 30 days, not daily billing.</p></div><ul className="space-y-2 text-xs border-t pt-3">{['Role matching and grounded drafts','Consent-controlled preparation queue','Supported form assistance and tracking'].map(x=><li key={x} className="flex gap-2"><span aria-hidden="true" className="text-primary">•</span>{x}</li>)}</ul><p className="text-xs text-text-secondary-light dark:text-text-secondary-dark flex-1">Up to {tier.dailyMatches} daily matches and {tier.monthlyApplications} monthly application attempts. Verified receipts are tracked separately; daily safety and consent limits apply.</p><Link to={ROUTES.SUBSCRIPTIONS+'?plan='+tier.id} className="rounded-xl px-3 py-2.5 font-semibold text-sm text-center bg-primary text-white">Review {tier.name} plan</Link><button type="button" disabled className="rounded-lg border p-2 text-xs text-text-secondary-light dark:text-text-secondary-dark opacity-75 cursor-not-allowed">Buy subscription · Unavailable</button></article>)}</div>
      <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">No purchase, charges or hiring guarantee. Employers determine eligibility, screening, interviews and hiring. You may continue with free tools at any time.</p>
    </Card>
  </section>;
}
