import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import {
  agentApi,
  type AgentState,
  type AgentSettings,
  type AgentTask,
} from "@/services/api/apiClient";
import { SEO } from "@/components/shared/SEO";
import { toast } from "@/store/toastStore";
import { ROUTES } from "@/config/appConfig";
import PrivateArchive from "./PrivateArchive";
import FormAssistPanel from "@/components/shared/FormAssistPanel";
import {AutomationOnboarding,AutomationPlans} from "@/components/shared/AutomationOnboarding";

const initial: AgentSettings = {
  enabled: false,
  consent: false,
  roles: [],
  skills: [],
  locations: [],
  employmentTypes: ["INTERNSHIP"],
  remoteModes: ["REMOTE", "HYBRID", "ONSITE"],
  dailyLimit: 5,
};
const split = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
const label: Record<string, string> = {
  QUEUED: "Queued",
  READY_FOR_REVIEW: "Ready for review",
  NEEDS_ATTENTION: "Needs attention",
  HANDOFF_REQUIRED: "Complete employer form",
  USER_REPORTED: "Reported by you · unverified",
  CANCELLED: "Cancelled",
  VERIFIED_SUBMITTED: "Verified employer submission",
  SUBMITTING: "Submission initiated · do not resend",
  UNCERTAIN: "Uncertain · do not resend",
};
const timeValue = (value?: string | null) => value ? Date.parse(value) || 0 : 0;
const dateLabel = (value?: string | null) => timeValue(value) ? new Date(value!).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}) : "Not recorded";
const remainingLabel = (until: number, now: number) => {
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
};
const fieldClass =
  "w-full p-3 mt-1 rounded-lg border border-border-light dark:border-border-dark bg-bg-light dark:bg-bg-dark text-text-primary-light dark:text-text-primary-dark";
export default function Automation() {
  const [data, setData] = useState<AgentState | null>(null);
  const [workspaceIntent,setWorkspaceIntent]=useState(false);
  const [settings, setSettings] = useState(initial);
  const [roles, setRoles] = useState("");
  const [skills, setSkills] = useState("");
  const [locations, setLocations] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [clock, setClock] = useState(Date.now);
  const [runNotice, setRunNotice] = useState("");
  const [taskFilter,setTaskFilter]=useState("ALL");
  const [historyFilter,setHistoryFilter]=useState("ALL");
  const [backgroundFirst,setBackgroundFirst]=useState("");
  const [backgroundLast,setBackgroundLast]=useState("");
  const [backgroundConfirm,setBackgroundConfirm]=useState(false);
  const readVersion = useRef(0);
  const mutationInFlight = useRef(false);
  const hydrated = useRef(false);
  const [receipt, setReceipt] = useState<Record<string, string>>({});
  const [submission, setSubmission] = useState<{
    key: string;
    firstName: string;
    lastName: string;
    consent: boolean;
    liveConfirmed: boolean;
  } | null>(null);
  const refresh = async () => {
    if (mutationInFlight.current) return;
    const version = ++readVersion.current;
    setError("");
    try {
      const value = await agentApi.get();
      if (version === readVersion.current && !mutationInFlight.current) {
        setData(value);
        if (!hydrated.current) {
          hydrated.current = true;
          setSettings(value.settings);
          setRoles(value.settings.roles.join(", "));
          setSkills(value.settings.skills.join(", "));
          setLocations(value.settings.locations.join(", "));
        }
      }
    } catch (e) {
      if (version === readVersion.current) setError((e as Error).message);
    }
  };
  useEffect(() => {
    let alive = true;
    const version = ++readVersion.current;
    agentApi.get().then((value) => {
      if (!alive || version !== readVersion.current) return;
      setData(value);
      hydrated.current = true;
      setSettings(value.settings);
      setRoles(value.settings.roles.join(", "));
      setSkills(value.settings.skills.join(", "));
      setLocations(value.settings.locations.join(", "));
    }).catch((e) => alive && version === readVersion.current && setError(e.message));
    return () => {
      alive = false;
      readVersion.current++;
    };
  }, []);
  useEffect(() => {
    // Poll the read-only status, not the run endpoint. Never reset unsaved preferences.
    // A mutation invalidates in-flight reads so last-run information cannot rewind.
    if (!data) return;
    let alive = true;
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== "visible" || mutationInFlight.current) return;
      const version = ++readVersion.current;
      try {
        const value = await agentApi.get();
        if (alive && version === readVersion.current && !mutationInFlight.current) setData(value);
      } catch { /* retain the last server snapshot; manual refresh reports errors */ }
    },15000);
    return () => {alive = false; window.clearInterval(timer);};
  }, [Boolean(data)]);
  const execute = async (operation: () => Promise<AgentState>) => {
    if (mutationInFlight.current) return;
    mutationInFlight.current = true;
    readVersion.current++;
    setBusy(true);
    setError("");
    setRunNotice("");
    try {
      const value = await operation();
      setData(value);
      if (value.runDisposition === "PROCESS_BUSY") {
        setRunNotice("The shared application worker is busy. This request did not start a new run. Your scheduled run remains eligible when its limits permit.");
      } else if (value.runDisposition === "NOT_DUE_OR_COOLDOWN") {
        setRunNotice("This request did not start a new run. The agent may be paused, already running, or waiting for a cooldown or retry. Check its current schedule below.");
      } else if(value.runDisposition==="DRY_RUN"){
        setRunNotice("Dry-run validation completed. Nothing was sent and no submission allowance was used.");
      } else if(value.runDisposition==="USER_PAUSE"){
        setRunNotice("Your automation is paused by an administrator. No new run started.");
      } else if(value.runDisposition==="GLOBAL_PAUSE"){
        setRunNotice("Automation is globally paused. No new run started.");
      } else if(value.runDisposition==="QUOTA_REACHED"){
        setRunNotice("Your applicable quota has been reached. No new run started.");
      } else if(value.runDisposition==="ENTITLEMENT_REQUIRED"){
        setRunNotice("An active paid subscription is required. No new run started.");
      }
    } catch (e) {
      setError((e as Error).message);
      toast.error("Application agent", (e as Error).message);
    } finally {
      mutationInFlight.current = false;
      setBusy(false);
    }
  };
  const save = (enabled: boolean) =>
    execute(async () => {
      const saved = await agentApi.save({
        ...settings,
        enabled,
        roles: split(roles),
        skills: split(skills),
        locations: split(locations),
      });
      setSettings(saved.settings);
      return saved;
    });
  const doTask = (task: AgentTask, action: string) =>
    execute(() => agentApi.task(task.key, action, receipt[task.key]));
  const toggle = (type: "employmentTypes" | "remoteModes", value: string) =>
    setSettings((prev) => ({
      ...prev,
      [type]: prev[type].includes(value)
        ? prev[type].filter((x) => x !== value)
        : [...prev[type], value],
    }));
  const paid = data?.entitlement?.allowed === true;
  const workflow=data?.workflow;
  const activeWorkflow=Boolean(workflow && !workflow.paused&&!workflow.userPaused);
  const dryRun=workflow?.dryRun!==false;
  const usage=workflow?.usage;
  const planLimits=data?.entitlement?.limits;
  const dayPass=data?.entitlement?.billingPeriod==='DAY';
  const maxDaily=planLimits?.dailyMatches??25;
  const monthlyRemaining=usage?Math.max(0,usage.monthlyLimit-usage.monthlyAttempted-usage.monthlyReserved):null;
  const dailyRemaining=usage?Math.max(0,usage.dailyLimit-usage.dailyAttempted-usage.dailyReserved):null;
  const canAssist=paid&&activeWorkflow&&Boolean(data?.settings.enabled&&data.settings.consent);
  const canPrepare=canAssist&&monthlyRemaining!==null&&monthlyRemaining>0;
  const canSubmit=canAssist&&(dryRun||(monthlyRemaining!==null&&monthlyRemaining>0&&dailyRemaining!==null&&dailyRemaining>0));
  const tasks = (data?.tasks || []).filter(t => t.method !== "MANUAL");
  const visibleTasks=tasks.filter(t=>taskFilter==="ALL"||t.state===taskFilter);
  const history=(workflow?.runHistory??[]).filter(run=>historyFilter==="ALL"||run.status===historyFilter);
  const exportApplications=async()=>{
    try{const report=await agentApi.report();const blob=new Blob([JSON.stringify(report.applications,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="applyone-application-history.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
    catch{setRunNotice("Application history unavailable. Please retry.");}
  };
  const exportHistory=()=>{
    if(!history.length)return;
    const blob=new Blob([JSON.stringify(history.map(({id,status,startedAt,finishedAt,stages,considered,matched,prepared,attention,message})=>({id,status,startedAt,finishedAt,stages,considered,matched,prepared,attention,message})),null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="applyone-run-history.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const ready = tasks.filter((t) => t.state === "READY_FOR_REVIEW").length;
  const attention = tasks.filter((t) =>
    ["NEEDS_ATTENTION", "HANDOFF_REQUIRED"].includes(t.state),
  ).length;
  const scheduler = data?.scheduler;
  const leaseUntil = timeValue(scheduler?.leaseExpiresAt);
  const retryUntil = timeValue(scheduler?.retryNotBefore);
  const manualUntil = timeValue(scheduler?.manualAvailableAt);
  const blockedUntil = Math.max(leaseUntil, retryUntil, manualUntil);
  useEffect(() => {
    // Tick countdowns only while a server-provided deadline is pending. Do not
    // rerender the entire prepared queue every second while the agent is idle.
    let timer: number | undefined;
    const tick = () => {
      if (document.visibilityState === "visible") setClock(Date.now());
      if (Date.now() >= blockedUntil && timer !== undefined) window.clearInterval(timer);
    };
    tick();
    if (blockedUntil > Date.now()) timer = window.setInterval(tick,1000);
    document.addEventListener("visibilitychange",tick);
    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener("visibilitychange",tick);
    };
  }, [blockedUntil]);
  const workspaceOpen=workspaceIntent||Boolean(data?.settings.enabled)||tasks.length>0;
  const join=()=>{
    setWorkspaceIntent(true);
    const target=data?.settings.enabled?'automation-workspace':'automation-preferences';
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const node=document.getElementById(target);
      node?.focus({preventScroll:true});
      node?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
    }));
  };
  const pause=()=>{if(data?.settings.enabled)execute(async()=>{const saved=await agentApi.save({...data.settings,enabled:false});setSettings(saved.settings);return saved;});};
  const preferencesReady=Boolean(split(roles).length&&split(skills).length&&settings.employmentTypes.length&&settings.remoteModes.length&&Number.isInteger(settings.dailyLimit)&&settings.dailyLimit>=1&&settings.dailyLimit<=maxDaily);
  useEffect(() => { setSubmission(null); }, [canAssist,dryRun]);
  const activeLease = leaseUntil > clock;
  const cooling = blockedUntil > clock;
  const retrying = retryUntil > clock;
  const preparationStatus = !data ? "Loading" : !paid ? "Subscription required" : !workflow ? "Safety status unavailable" : workflow.paused||workflow.userPaused ? "Paused by administrator" : monthlyRemaining===0 ? dayPass?"Pass quota reached":"Monthly quota reached" : !data.settings.enabled || !data.settings.consent ? "Paused" :
    activeLease ? "Preparation lease active" : retrying ? "Waiting to retry" :
    data.pipeline?.status === "RUNNING" ? "Previous lease expired · awaiting recovery" :
    manualUntil > clock ? "Cooling down" : "Available for preparation";
  return (
    <div className="max-w-6xl mx-auto pb-12 space-y-8 text-left">
      <SEO
        title="Application Automation"
        description="Prepare and review your career applications."
      />
      {!workspaceOpen&&error&&<div role="alert" className="rounded-xl border border-red-300 p-4 text-sm text-red-700">{error} <Button size="sm" variant="outline" onClick={refresh}>Retry</Button></div>}
      <AutomationOnboarding data={data} onJoin={join} onPause={pause} workspaceOpen={workspaceOpen} busy={busy}/>
      {workspaceOpen&&<section aria-labelledby="automation-workspace" className="space-y-6">
      <header className="flex flex-col sm:flex-row justify-between gap-4 border-b border-border-light dark:border-border-dark pb-5">
        <div>
          <p className="text-xs uppercase tracking-wider font-bold text-primary">
            Career automation
          </p>
          <h2 id="automation-workspace" tabIndex={-1} className="text-3xl font-semibold mt-1 scroll-mt-6">Automation workspace</h2>
          <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-2">
            Match your confirmed skills against current employer descriptions, prepare and review a queue. Nothing is submitted by preparing a match.
          </p>
        </div>
        <div className="flex gap-2 self-start flex-wrap">
          <Link to={ROUTES.MANUAL_APPLY} className="rounded-lg border px-3 py-2 text-sm font-semibold text-primary">Manual Apply →</Link>
          <Button variant="outline" onClick={refresh} disabled={busy}>
            Refresh
          </Button>
          <Button
            onClick={() => execute(agentApi.run)}
            disabled={busy || !canPrepare || cooling}
          >
            {activeLease ? "Run in progress" : retrying ? "Waiting to retry" : cooling ? "Cooling down" : paid&&monthlyRemaining===0?dayPass?"Pass quota reached":"Monthly quota reached":"Find matches"}
          </Button>
        </div>
      </header>
      {data && !paid && <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div><h3 className="font-semibold">Automation requires a paid subscription</h3><p className="text-sm mt-1 text-text-secondary-light dark:text-text-secondary-dark">Your existing queue and preferences remain accessible. New preparation, form assistance and authorized submission are paused until paid access is verified.</p></div>
        <Link to={ROUTES.SUBSCRIPTIONS} className="shrink-0 inline-flex justify-center rounded-lg border border-primary text-primary px-4 py-2 text-sm font-medium">Plans & billing</Link>
      </Card>}
      {workflow && <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-lg">Workflow safety & allowance</h3><span className="rounded-full px-3 py-1 text-xs font-semibold bg-slate-100 dark:bg-slate-800">{workflow.userPaused?"Account paused":workflow.paused?"Globally paused":dryRun?"Dry-run only":"Authorized channels armed"}</span></div>
        <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark">{workflow.paused||workflow.userPaused?"New automated actions are paused. Existing history remains available.":dryRun?"Validation and preparation are allowed; no employer API submission is sent in dry-run mode.":"Live submission is possible only via an authorized employer channel and your explicit individual or narrowly scoped background consent."} Daily/monthly usage follows {workflow.timezone}.</p>
        {paid&&planLimits&&<p className="text-sm font-semibold">{data?.entitlement?.planSlug} plan · up to {planLimits.dailyMatches} {dayPass?"matches per pass":"daily matches"} · {planLimits.monthlyApplications} {dayPass?"application attempts per pass":"monthly application attempts"}</p>}
        {usage?<><div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {([["Verified today",usage.dailyVerified],[dayPass?"Verified this pass":"Verified this month",usage.monthlyVerified],["Daily attempts remaining",dailyRemaining],[dayPass?"Pass attempts remaining":"Monthly attempts remaining",monthlyRemaining]] as const).map(([label,value])=><div key={label} className="border border-border-light dark:border-border-dark rounded-lg p-3"><p className="text-xs">{label}</p><p className="font-semibold text-lg">{value??"—"}</p></div>)}</div>
        <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Attempt limits include outstanding reservations and uncertain sends; verified receipts are counted separately. Today: {usage.dailyAttempted} attempts, {usage.dailyReserved} reserved. {dayPass?"This pass":"This month"}: {usage.monthlyAttempted} attempts, {usage.monthlyReserved} reserved. Manual applications are not automatically verified.</p></>:<p className="text-sm">Usage is not available; live submission stays disabled.</p>}
        <div className="border rounded-lg p-3 space-y-2 text-sm">
          <h3 className="font-semibold">Optional background applications</h3>
          <p>ApplyOne can send your confirmed first and last name, email, phone and exact active resume to employer-authorized Greenhouse boards only, when verified eligibility and your saved preferences match. Custom questions, assessments, extra consent, unsupported providers or incomplete evidence always pause for review. Changing profile, resume or preferences requires renewed authorization. This never bypasses site protections.</p>
          <p>Authorization: {data?.backgroundAuthorization?.enabled?"Recorded":"Off"} · Server: {data?.backgroundAuthorization?.serverEnabled?"Available (other guards apply)":"Disabled; no background submission"}</p>
          <div className="grid grid-cols-2 gap-2"><label>First name<input className={fieldClass} value={backgroundFirst} onChange={e=>setBackgroundFirst(e.target.value)} placeholder={data?.backgroundAuthorization?.firstName||"Confirm first name"} /></label><label>Last name<input className={fieldClass} value={backgroundLast} onChange={e=>setBackgroundLast(e.target.value)} placeholder={data?.backgroundAuthorization?.lastName||"Confirm last name"} /></label></div>
          <label className="flex gap-2 items-start"><input type="checkbox" checked={backgroundConfirm} onChange={e=>setBackgroundConfirm(e.target.checked)}/> I explicitly authorize only the data and employer method described above, subject to subscription, quota and matching rules.</label>
          <div className="flex gap-2 flex-wrap"><Button size="sm" disabled={busy||!paid||!data?.settings.enabled||!data.settings.consent||!backgroundConfirm||!backgroundFirst.trim()||!backgroundLast.trim()} onClick={()=>execute(async()=>{const next=await agentApi.backgroundConsent({enabled:true,firstName:backgroundFirst,lastName:backgroundLast,noticeVersion:data?.backgroundAuthorization?.noticeVersion,confirmed:true});setBackgroundConfirm(false);return next;})}>Authorize / renew</Button>{data?.backgroundAuthorization?.enabled&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>execute(()=>agentApi.backgroundConsent({enabled:false}))}>Withdraw background authorization</Button>}</div>
        </div>
        {Boolean(data?.settings.consent)&&<Button variant="outline" disabled={busy} onClick={()=>{if(window.confirm("Withdraw preparation consent and pause the agent? Past history remains available; already sent applications cannot be recalled."))execute(async()=>{const next=await agentApi.save({...data!.settings,consent:false,enabled:false});setSettings(next.settings);return next;});}}>Withdraw consent & pause</Button>}
      </Card>}
      {runNotice && <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-800 dark:text-amber-200">{runNotice}</div>}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ["Agent", preparationStatus],
          [
            "Matched & prepared today",
            data?`${data.todayPrepared}/${Math.min(data.settings.dailyLimit,maxDaily)}`:"—",
          ],
          ["Ready to review", ready],
          ["Needs action", attention],
          ["Uncertain / failed",tasks.filter(t=>["UNCERTAIN","FAILED"].includes(t.state)).length],
        ].map(([name, value]) => (
          <Card key={name} className="p-4">
            <div className="text-xs text-text-secondary-light dark:text-text-secondary-dark">
              {name}
            </div>
            <div className="text-lg font-semibold mt-1 break-words">{value}</div>
          </Card>
        ))}
      </div>
      {workflow?.runHistory && <Card className="p-5 space-y-3">
        <div className="flex flex-wrap justify-between gap-2 items-center"><h2 className="font-semibold text-lg">Recorded run history</h2><div className="flex flex-wrap gap-2 items-center"><label className="text-xs">Status <select value={historyFilter} onChange={e=>setHistoryFilter(e.target.value)} className="rounded-lg border border-border-light dark:border-border-dark bg-transparent p-2"><option value="ALL">All</option>{[...new Set(workflow.runHistory.map(r=>r.status))].map(status=><option key={status}>{status}</option>)}</select></label><Button size="sm" variant="outline" disabled={!history.length} onClick={exportHistory}>Export displayed history</Button><Button size="sm" variant="outline" onClick={exportApplications}>Download application history</Button></div></div>
        {history.length===0?<p className="text-sm">No recorded runs match this filter.</p>:<div className="divide-y divide-border-light dark:divide-border-dark">{history.map(run=><details key={run.id} className="py-3"><summary className="cursor-pointer font-semibold text-sm">{run.status.replaceAll("_"," ")} · {dateLabel(run.startedAt)}</summary><p className="mt-2 text-xs">Finished: {dateLabel(run.finishedAt)}{typeof run.matched==="number"?" · "+run.matched+" matched":""}{typeof run.prepared==="number"?" · "+run.prepared+" prepared":""}</p>{run.message&&<p className="text-sm mt-2">{run.message}</p>}<ol className="mt-2 space-y-1">{run.stages?.map((stage,i)=><li key={i} className="text-xs">{stage.name.replaceAll("_"," ")} · {dateLabel(stage.at)}</li>)}</ol></details>)}</div>}
      </Card>}
      <Card className="p-5 space-y-3">
        <h2 className="font-bold text-lg">Last pipeline run</h2>
        <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark">Find current openings, match your listed skills, prepare grounded draft evidence and ask for review. No preparation step verifies eligibility or submits an application.</p>
        {data?.pipeline?<>
          <div className="flex flex-wrap items-center gap-3 text-sm"><span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 font-semibold">{data.pipeline.status.replaceAll("_"," ")}</span><span>Started: {dateLabel(data.pipeline.startedAt)}</span><span>Finished: {dateLabel(data.pipeline.finishedAt)}</span></div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{([["Considered",data.pipeline.considered],["Matched",data.pipeline.matched],["Prepared",data.pipeline.prepared],["Needs attention",data.pipeline.attention]] as const).filter(([,value])=>typeof value==="number").map(([name,value])=><div className="rounded-lg border border-border-light dark:border-border-dark p-3" key={name}><p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">{name}</p><p className="text-lg font-bold">{value}</p></div>)}</div>
          {data.pipeline.message&&<p className="text-sm">{data.pipeline.message}</p>}
          {Boolean(data.pipeline.stages?.length)&&<ol className="text-sm space-y-1">{data.pipeline.stages?.map((stage,i)=><li key={i} className="flex flex-wrap gap-2"><span className="font-medium">{stage.name.replaceAll("_"," ")}</span><span className="text-text-secondary-light dark:text-text-secondary-dark">{dateLabel(stage.at)}</span></li>)}</ol>}
        </>:<p className="text-sm">No recorded run yet. Enable your agent and select Find matches to begin.</p>}
        <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Next scheduled run: {dateLabel(data?.nextRunAt)}{data?.nextRunAt ? " (earliest scheduled time; worker availability and limits may delay it)" : ""}</p>
      </Card>
      {scheduler && <Card className="p-5 space-y-4">
        <div>
          <h2 className="font-bold text-lg">Scheduler health</h2>
          <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark">A durable per-candidate lease prevents overlap; retries wait after failures. Preparation is not employer submission.</p>
        </div>
        <div className="rounded-lg border border-border-light dark:border-border-dark p-4 space-y-2">
          <p className="text-sm font-semibold">{preparationStatus}</p>
          <div className="text-xs space-y-1 text-text-secondary-light dark:text-text-secondary-dark">
            <p>Last run attempt: {dateLabel(scheduler.lastRunAt)}</p>
            <p>Manual preparation available: {manualUntil > clock ? `${remainingLabel(manualUntil,clock)} · ` : ""}{dateLabel(scheduler.manualAvailableAt)}</p>
            {scheduler.retryNotBefore && <p>Retry not before: {retrying ? `${remainingLabel(retryUntil,clock)} · ` : ""}{dateLabel(scheduler.retryNotBefore)}</p>}
            {scheduler.leaseExpiresAt && <p>{activeLease ? "Lease expires" : "Previous lease expired"}: {activeLease ? `${remainingLabel(leaseUntil,clock)} · ` : ""}{dateLabel(scheduler.leaseExpiresAt)}</p>}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {([["Run attempts",scheduler.runAttempts],["Consecutive failures",scheduler.consecutiveFailures],["Recovered runs",scheduler.recoveredRuns],["Process worker limit",scheduler.processConcurrencyLimit]] as const)
            .filter(([,value])=>typeof value === "number").map(([name,value])=><div key={name} className="rounded-lg border border-border-light dark:border-border-dark p-3"><p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">{name}</p><p className="font-bold text-xl">{value}</p></div>)}
        </div>
        {!paid || !data?.settings.enabled || !data.settings.consent ? <p className="text-xs">Agent paused. No new preparations start until paid access is active and enabled with consent; the retry schedule is retained.</p> :
          retrying ? <p className="text-sm text-amber-700 dark:text-amber-300">Preparation is waiting after a failure. Your next eligible retry is in {remainingLabel(retryUntil,clock)}. Saving preferences does not bypass this wait.</p> : null}
        <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">The worker limit is per server process, not a global capacity guarantee. Counts record actual preparation attempts, not applications submitted.</p>
      </Card>}
      <Card className="p-5 md:p-6 space-y-5">
        <div>
          <h2 id="automation-preferences" tabIndex={-1} className="font-bold text-lg scroll-mt-6">Matching preferences & consent</h2>
          <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark">
            Only include skills you genuinely possess. The score compares recognized skill mentions in the employer’s description; it is not proof of required skills or an employer ATS score.
          </p>
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          <label className="text-sm font-semibold">
            Target role titles{" "}
            <input
              className={fieldClass}
              value={roles}
              onChange={(e) => setRoles(e.target.value)}
              placeholder="Software engineer, AI intern"
            />
          </label>
          <label className="text-sm font-semibold">
            Confirmed skills{" "}
            <input
              className={fieldClass}
              value={skills}
              onChange={(e) => setSkills(e.target.value)}
              placeholder="Python, React, SQL"
            />
          </label>
          <label className="text-sm font-semibold">
            Locations (optional){" "}
            <input
              className={fieldClass}
              value={locations}
              onChange={(e) => setLocations(e.target.value)}
              placeholder="Bengaluru, India"
            />
            <span className="block mt-1 text-xs font-normal text-text-secondary-light dark:text-text-secondary-dark">
              Only jobs listing one of these locations are matched.
            </span>
          </label>
          <label className="text-sm font-semibold">
            Daily preparation limit{" "}
            <input
              className={fieldClass}
              type="number"
              min={1}
              max={maxDaily}
              value={settings.dailyLimit}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  dailyLimit: Number(e.target.value),
                }))
              }
            />
            <span className="block mt-1 text-xs font-normal">
              {planLimits?`Maximum for your plan: ${maxDaily}.`:"Choose a preference; applicable plan limits are enforced when enabled."} {dayPass?"Pass preparation limits remain fixed until the 24-hour pass expires.":`Daily reset follows ${workflow?.timezone||"the server clock"}.`} Preparations do not count as submitted.
            </span>
          </label>
        </div>
        <fieldset>
          <legend className="text-sm font-semibold mb-2">
            Employment types
          </legend>
          <div className="flex flex-wrap gap-3">
            {[
              "INTERNSHIP",
              "FULL_TIME",
              "PART_TIME",
              "CONTRACT",
              "FREELANCE",
            ].map((v) => (
              <label className="text-sm flex gap-2 items-center" key={v}>
                <input
                  type="checkbox"
                  checked={settings.employmentTypes.includes(v)}
                  onChange={() => toggle("employmentTypes", v)}
                />
                {v.replace("_", " ")}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold mb-2">Work modes</legend>
          <div className="flex gap-3 flex-wrap">
            {["REMOTE", "HYBRID", "ONSITE"].map((v) => (
              <label className="text-sm flex gap-2 items-center" key={v}>
                <input
                  type="checkbox"
                  checked={settings.remoteModes.includes(v)}
                  onChange={() => toggle("remoteModes", v)}
                />
                {v}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-start gap-3 text-sm border border-border-light dark:border-border-dark rounded-xl p-4">
          <input
            className="mt-1"
            type="checkbox"
            checked={settings.consent}
            onChange={(e) =>
              setSettings((s) => ({ ...s, consent: e.target.checked }))
            }
          />
          <span>
            I authorize ApplyOne to use these preferences and my saved profile
            to prepare applications in my private queue. I understand employer
            forms, credentials, screening questions and submission require my
            own review.
          </span>
        </label>
        {!preferencesReady&&<p className="text-xs text-amber-700 dark:text-amber-300">Confirm role titles, genuine skills, work types, work modes and a preparation limit from 1 to 10 before enabling.</p>}
        <div className="flex flex-wrap gap-3">
          <Button
            onClick={() => save(true)}
            disabled={busy || !data || !paid || !activeWorkflow || !settings.consent || !preferencesReady}
          >
            Save & enable agent
          </Button>
          <Button
            variant="outline"
            onClick={() => save(false)}
            disabled={busy || !data}
          >
            Save & pause
          </Button>
          <Link
            className="text-sm text-primary self-center underline"
            to={ROUTES.DASHBOARD}
          >
            Update saved resume
          </Link>
        </div>
      </Card>
      <PrivateArchive />
      <Card className="p-5 md:p-6">
        <h2 className="font-bold text-lg">Application pipeline</h2>
        <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-1">
          Match → Prepare → Review → Authorized submission or employer handoff.
          An applicant-reported receipt is separate from verified submission. Manual submissions and updates are available in your dashboard.
        </p>
        <label className="mt-4 block text-sm">Filter by status <select value={taskFilter} onChange={e=>setTaskFilter(e.target.value)} className="ml-2 rounded-lg border border-border-light dark:border-border-dark bg-transparent p-2"><option value="ALL">All statuses</option>{[...new Set(tasks.map(t=>t.state))].map(state=><option key={state} value={state}>{label[state]??state}</option>)}</select></label>
        {!data && !error ? (
          <p
            role="status"
            className="py-8 text-sm text-text-secondary-light dark:text-text-secondary-dark"
          >
            Loading your queue…
          </p>
        ) : visibleTasks.length === 0 ? (
          <div className="p-8 text-center text-sm">
            {tasks.length?"No applications match this status.":"No prepared applications yet. Enable the agent and find matching jobs."}
          </div>
        ) : (
          <div className="divide-y divide-border-light dark:divide-border-dark mt-5">
            {visibleTasks.map((t) => (
              <article key={t.key} className="py-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold">
                    {t.title}{" "}
                    <span className="font-normal text-sm">· {t.company}</span>
                  </h3>
                  <span className="rounded-full bg-blue-50 dark:bg-blue-950/40 px-2.5 py-1 text-xs font-bold text-blue-700 dark:text-blue-300">
                    {label[t.state] || t.state}
                  </span>
                </div>
                <p className="text-sm">
                  {t.location || "Location not listed"} ·{" "}
                  {t.score === null
                    ? "No recognized skill mentions to score"
                    : `${t.score}% employer-text skill overlap`}{" "}
                  · {t.sourceName}
                </p>
                <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark">
                  {t.reason}
                </p>
                {t.profileSource && (
                  <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">
                    Profile:{" "}
                    {t.profileSource === "PRIVATE_DRIVE_CURRENT"
                      ? "Current private Drive snapshot"
                      : "Confirmed ApplyOne account"}
                  </p>
                )}
                {t.matched.length > 0 && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">
                    Matched: {t.matched.join(", ")}
                  </p>
                )}
                {t.missing.length > 0 && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    Employer mentions to review: {t.missing.join(", ")}
                  </p>
                )}
                {t.grounding && (
                  <details className="rounded-lg border border-border-light dark:border-border-dark p-3 text-sm">
                    <summary className="cursor-pointer font-semibold">Grounded match evidence · local retrieval</summary>
                    <p className="mt-2">{t.grounding.summary}</p>
                    <p className="mt-1 text-xs text-text-secondary-light dark:text-text-secondary-dark">TF-IDF cosine retrieval and extractive summary; not a trained model, ATS score or guarantee.</p>
                    <ul className="mt-2 space-y-2">
                      {t.grounding.sources.map(source => <li key={source.id}><span className="font-semibold">{source.source}</span>: {source.text}</li>)}
                    </ul>
                  </details>
                )}
                {t.draft&&<details className="rounded-lg border border-border-light dark:border-border-dark p-3 text-sm">
                  <summary className="cursor-pointer font-semibold">Prepared application draft · review required</summary>{!!t.eligibilityReview?.length&&<ul className="mt-2 text-xs list-disc pl-4">{t.eligibilityReview.map(item=><li key={item}>{item}</li>)}</ul>}{!!t.eligibilityDimensions?.length&&<p className="text-xs mt-2">Structured evidence: {t.eligibilityDimensions.map(d=>d.name.replaceAll("_"," ")+": "+(d.passed?"aligned":"not aligned")).join(" · ")}</p>}<p className="mt-2 whitespace-pre-wrap">{t.draft.summary}</p>{t.draft.coverLetter&&<details className="mt-3"><summary className="font-semibold cursor-pointer">Cover letter draft (review before using)</summary><p className="whitespace-pre-wrap text-sm mt-2">{t.draft.coverLetter}</p></details>}{t.draft.resumeEvidence&&<details className="mt-3"><summary className="font-semibold cursor-pointer">Private resume evidence · {t.draft.resumeEvidence.status}</summary><p className="text-xs">Detected terms and sections are not independently confirmed facts. Review and update your profile before use.</p><p>Skills: {t.draft.resumeEvidence.skills.join(", ")||"None extracted"}</p><p>Education: {t.draft.resumeEvidence.education.join(" · ")||"Review manually"}</p><p>Experience: {t.draft.resumeEvidence.experience.join(" · ")||"Review manually"}</p></details>}<p className="text-xs mt-2 font-medium">Validation: {t.draft.validation}</p><p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Prepared {dateLabel(t.draft.preparedAt)}. Review the facts and employer requirements yourself; nothing is sent by preparing a draft.</p>
                </details>}
                {["READY_FOR_REVIEW","HANDOFF_REQUIRED"].includes(t.state)&&paid&&<FormAssistPanel task={t} onPrepared={refresh} disabled={busy||!canAssist}/>}
                {canAssist && submission?.key === t.key && (
                  <div className="p-4 space-y-3 border border-border-light dark:border-border-dark rounded-lg">
                    <h4 className="font-semibold">
                      Review one application to {t.company}
                    </h4>
                    <p className="text-sm">
                      Confirm the name matching your saved profile. {dryRun?"This validation does not send your data to an employer.":"Your saved email, phone, name and current resume will be sent only after confirmation."} Custom required questions and special consent must be completed yourself.
                    </p>
                    <div className="grid sm:grid-cols-2 gap-2">
                      <label className="text-sm">
                        First name
                        <input
                          className={fieldClass}
                          value={submission.firstName}
                          onChange={(e) =>
                            setSubmission({
                              ...submission,
                              firstName: e.target.value,
                            })
                          }
                        />
                      </label>
                      <label className="text-sm">
                        Last name
                        <input
                          className={fieldClass}
                          value={submission.lastName}
                          onChange={(e) =>
                            setSubmission({
                              ...submission,
                              lastName: e.target.value,
                            })
                          }
                        />
                      </label>
                    </div>
                    <label className="flex gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={submission.consent}
                        onChange={(e) =>
                          setSubmission({
                            ...submission,
                            consent: e.target.checked,
                          })
                        }
                      />
                      {dryRun?"I consent to validating this application without sending it.":"I authorize this specific employer submission using my confirmed profile and resume."}
                    </label>
                    {!dryRun&&<label className="flex gap-2 text-sm font-semibold"><input type="checkbox" checked={submission.liveConfirmed} onChange={e=>setSubmission({...submission,liveConfirmed:e.target.checked})}/>I confirm that this will send my information to this specific employer through its authorized channel.</label>}
                    <div className="flex gap-2">
                      <Button
                        disabled={
                          busy || !canSubmit ||
                          (!dryRun&&!submission.liveConfirmed) || !submission.consent ||
                          !submission.firstName.trim() ||
                          !submission.lastName.trim()
                        }
                        onClick={() =>
                          execute(async () => {
                            const result = await agentApi.submit(
                              t.key,
                              {...submission,liveConfirmed:!dryRun&&submission.liveConfirmed},
                            );
                            setSubmission(null);
                            return result;
                          })
                        }
                      >
                        {dryRun?"Validate only · no send":"Submit once"}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => setSubmission(null)}
                      >
                        Back
                      </Button>
                    </div>
                  </div>
                )}
                {t.receipt && <p className="text-xs">{t.state === "VERIFIED_SUBMITTED" ? "Employer receipt:" : "Your reported reference (unverified):"} {t.receipt}</p>}
                <div className="flex flex-wrap items-center gap-2">
                  {t.state === "READY_FOR_REVIEW" && (
                    <>
                      <Button
                        size="sm"
                        disabled={busy || !canAssist}
                        onClick={() => doTask(t, "approve")}
                      >
                        Open manual handoff
                      </Button>
                      {t.apiAvailable && (
                        <Button
                          size="sm"
                          disabled={busy || !canAssist}
                          onClick={() =>
                            setSubmission({
                              key: t.key,
                              firstName: "",
                              lastName: "",
                              consent: false,
                              liveConfirmed:false,
                            })
                          }
                        >
                          {dryRun?"Validate official API submission":"Review official API submission"}
                        </Button>
                      )}
                    </>
                  )}
                  {t.state === "NEEDS_ATTENTION" && (
                    <Button
                      size="sm"
                      disabled={busy || !canPrepare}
                      onClick={() => doTask(t, "retry")}
                    >
                      Retry preparation
                    </Button>
                  )}
                  {t.state === "HANDOFF_REQUIRED" && (
                    <>
                      <a
                        href={t.applicationUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-sm font-semibold underline text-primary"
                      >
                        Open employer application ↗
                      </a>
                      <label className="text-xs grow min-w-44">
                        Confirmation reference
                        <input
                          className={fieldClass}
                          maxLength={300}
                          value={receipt[t.key] || ""}
                          onChange={(e) =>
                            setReceipt((p) => ({
                              ...p,
                              [t.key]: e.target.value,
                            }))
                          }
                          placeholder="Confirmation number or receipt text"
                        />
                      </label>
                      <Button
                        size="sm"
                        disabled={busy || !receipt[t.key]?.trim()}
                        onClick={() => doTask(t, "report")}
                      >
                        Report submitted
                      </Button>
                    </>
                  )}
                  {[
                    "QUEUED",
                    "READY_FOR_REVIEW",
                    "NEEDS_ATTENTION",
                    "HANDOFF_REQUIRED",
                  ].includes(t.state) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => doTask(t, "cancel")}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </Card>
      </section>}
      <AutomationPlans />
    </div>
  );
}
