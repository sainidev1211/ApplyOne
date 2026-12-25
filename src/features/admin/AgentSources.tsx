import { useEffect, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { agentApi, agentAdminApi, operationalSheetsApi, type OperationalSheetsStatus, type AgentAdminScheduler, type AgentAdminAccount, type AgentAccountReport, type CompanyIdentityRegistry, type AgentWorkflowConfig, type ImportSource } from "@/services/api/apiClient";
type RefreshSource = Omit<ImportSource, "logs"> & { lastRunAt?: string | null; lastSuccessAt?: string | null; nextRunAt?: string | null; lastStatus?: string | null; failureCount?: number; leaseUntil?: string | null; stale?: boolean; logs: Array<{status:string;jobsAdded:number;jobsUpdated:number;jobsChanged?:number|null;jobsUnchanged?:number|null;jobsClosed?:number;errorMessage?:string}> };
const timestamp=(v?:string|null)=>v?Date.parse(v)||0:0;
const fmt=(v?:string|null)=>timestamp(v)?new Date(v!).toLocaleString():"Not yet";
const remaining=(deadline:number, now:number)=> {
  const secs=Math.max(0,Math.ceil((deadline-now)/1000)), minutes=Math.floor(secs/60);
  return minutes ? `${minutes}m ${secs%60}s` : `${secs}s`;
};
const sourceAvailable=(s:RefreshSource)=>Math.max(timestamp(s.lastRunAt) ? timestamp(s.lastRunAt)+10*60*1000 : 0, timestamp(s.leaseUntil), s.lastStatus==="FAILED"?timestamp(s.nextRunAt):0);
export default function AgentSources() {
  const [sources, setSources] = useState<RefreshSource[]>([]),
    [companies, setCompanies] = useState<{ id: string; name: string }[]>([]),
    [companyId, setCompanyId] = useState(""),
    [provider, setProvider] = useState("GREENHOUSE"),
    [boardUrl, setBoardUrl] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [scheduler, setScheduler] = useState<AgentAdminScheduler|null>(null),
    [workflow,setWorkflow]=useState<AgentWorkflowConfig|null>(null),
    [accounts,setAccounts]=useState<AgentAdminAccount[]>([]),
    [accountSearch,setAccountSearch]=useState(""),
    [accountError,setAccountError]=useState(""),
    [accountReport,setAccountReport]=useState<AgentAccountReport|null>(null),
    [reportError,setReportError]=useState(""),
    [eligibilityJob,setEligibilityJob]=useState(""),
    [eligibilityEvidence,setEligibilityEvidence]=useState(""),
    [eligibilityJson,setEligibilityJson]=useState('{ "allEligibilityCriteriaStructured": false }'),
    [eligibilityAttested,setEligibilityAttested]=useState(false),
    [eligibilityMessage,setEligibilityMessage]=useState(""),
    [sheetStatus,setSheetStatus]=useState<OperationalSheetsStatus|null>(null),
    [sheetError,setSheetError]=useState(""),
    [identityRegistry,setIdentityRegistry]=useState<CompanyIdentityRegistry|null>(null),
    [aliasId,setAliasId]=useState(""),
    [canonicalId,setCanonicalId]=useState(""),
    [aliasReason,setAliasReason]=useState(""),
    [aliasConfirmed,setAliasConfirmed]=useState(false),
    [aliasError,setAliasError]=useState(""),
    [healthError,setHealthError] = useState(""),
    [clock,setClock] = useState(Date.now);
  const readVersion = useRef(0);
  const mutationInFlight = useRef(false);
  const load = async (includeCompanies = false) => {
    const version = ++readVersion.current;
    const [s, o, c, a, sh, identity] = await Promise.allSettled([
      agentAdminApi.sources(),
      agentApi.overview(),
      includeCompanies ? agentAdminApi.companies() : Promise.resolve(null),
      agentApi.adminAccounts(),
      operationalSheetsApi.status(),
      agentApi.companyIdentities(),
    ]);
    if (version !== readVersion.current) return;
    if (s.status === "fulfilled") setSources(s.value as RefreshSource[]);
    else setError("Job sources unavailable.");
    if (o.status === "fulfilled") {
      setScheduler(o.value.scheduler ?? null);
      setWorkflow(o.value.workflow??null);
      setHealthError("");
    } else {
      setWorkflow(null);
      setHealthError("Agent scheduler status unavailable. Showing any previously fetched snapshot.");
    }
    if(identity.status==="fulfilled"){setIdentityRegistry(identity.value);setAliasError("");}else{setIdentityRegistry(null);setAliasError("Canonical company registry unavailable.");}
    if(sh.status==="fulfilled"){setSheetStatus(sh.value);setSheetError("");}else{setSheetStatus(null);setSheetError("Operational workbook status unavailable for this administrator.");}
    if(a.status==="fulfilled"){setAccounts(a.value);setAccountError("");}else setAccountError("Candidate queue status unavailable.");
    if (c.status === "fulfilled" && c.value) setCompanies(c.value.items);
    else if(c.status === "rejected") setError("Company directory unavailable.");
  };
  useEffect(() => {
    load(true);
    const timer = window.setInterval(() => {
      if (!mutationInFlight.current && document.visibilityState === "visible") load();
    },60000);
    return ()=>{window.clearInterval(timer);readVersion.current++;};
  }, []);
  const lastSourceDeadline=Math.max(0,...sources.map(sourceAvailable));
  useEffect(()=>{
    let timer:number|undefined;
    const tick=()=>{
      if(document.visibilityState==="visible")setClock(Date.now());
      if(Date.now()>=lastSourceDeadline&&timer!==undefined)window.clearInterval(timer);
    };
    tick();
    if(lastSourceDeadline>Date.now())timer=window.setInterval(tick,1000);
    document.addEventListener("visibilitychange",tick);
    return ()=>{
      if(timer!==undefined)window.clearInterval(timer);
      document.removeEventListener("visibilitychange",tick);
    };
  },[lastSourceDeadline]);
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    mutationInFlight.current = true;
    readVersion.current++;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await agentAdminApi.create({ companyId, provider, boardUrl });
      setBoardUrl("");
      setMessage("Official board source added.");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      mutationInFlight.current = false;
      setBusy(false);
    }
  };
  const run = async (id: string) => {
    mutationInFlight.current = true;
    readVersion.current++;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await agentAdminApi.run(id);
      if (r.status === "SUCCESS") {
        const detail = typeof r.jobsChanged === "number" && typeof r.jobsUnchanged === "number" ? ` (${r.jobsChanged} changed, ${r.jobsUnchanged} unchanged)` : "";
        setMessage(`Refresh succeeded: ${r.jobsAdded} created, ${r.jobsUpdated} refreshed${detail}, ${r.jobsClosed ?? 0} closed.`);
      } else if (r.status === "SKIPPED") {
        setMessage(`No new refresh started. ${r.errorMessage || "The source may be leased, cooling down, or waiting to retry."}`);
      } else {
        setError(`Refresh ${r.status.toLowerCase()}. ${r.errorMessage || "Check retry timing and source status."}`);
      }
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      mutationInFlight.current = false;
      setBusy(false);
    }
  };
  const configure=async(next:{paused:boolean;dryRun:boolean;minimumMatchScore?:number;runIntervalMinutes?:number})=>{
    if(busy||mutationInFlight.current||!workflow)return;
    if(!next.dryRun&&workflow.dryRun&&!window.confirm("Arm authorized employer API submission? This does not send anything now: candidates must individually approve or separately authorize evidence-complete basic submissions. Enable only with approved employer channels and verified credentials."))return;
    if(workflow.paused&&!next.paused&&!next.dryRun&&!window.confirm("Resume while live mode is armed? Candidates can initiate authorized submissions after explicit confirmation; separately gated background authorizations may also run."))return;
    mutationInFlight.current=true;readVersion.current++;setBusy(true);setError("");setMessage("");
    try{const saved=await agentApi.configureWorkflow(next);setWorkflow(saved);setMessage("Workflow configuration saved.");await load();}
    catch(e){setError((e as Error).message);await load();}
    finally{mutationInFlight.current=false;setBusy(false);}
  };
  const registerAlias=async()=>{
    if(busy||!identityRegistry||identityRegistry.sealed||!aliasConfirmed||!aliasId||!canonicalId||aliasId===canonicalId||!aliasReason.trim())return;
    setBusy(true);setAliasError("");
    try{await agentApi.registerCompanyAlias(aliasId,canonicalId,aliasReason);setAliasConfirmed(false);setAliasReason("");setMessage("Verified company alias saved; no existing application changed.");await load();}
    catch(e){setAliasError((e as Error).message);}
    finally{setBusy(false);}
  };
  const recordEligibility=async()=>{
    if(busy||!eligibilityAttested)return;
    setBusy(true);setEligibilityMessage("");
    try{const criteria=JSON.parse(eligibilityJson);const result=await agentApi.verifyEligibility(eligibilityJob.trim(),{confirmed:true,evidence:eligibilityEvidence.trim(),criteria});setEligibilityMessage(result.backgroundCompleteness?"Employer criteria recorded. Further user and provider gates apply.":"Partial evidence recorded; background submission stays blocked.");setEligibilityAttested(false);}
    catch(e){setEligibilityMessage((e as Error).message);}
    finally{setBusy(false);}
  };
  const openReport=async(userId:string,reconcile=false)=>{
    if(busy||mutationInFlight.current)return;
    setBusy(true);setReportError("");setAccountReport(null);
    try{setAccountReport(await (reconcile?agentApi.adminReconcile(userId):agentApi.adminReport(userId)));if(reconcile)await load();}
    catch(e){setReportError((e as Error).message);}
    finally{setBusy(false);}
  };
  const exportReport=()=>{
    if(!accountReport)return;
    const blob=new Blob([JSON.stringify(accountReport,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="applyone-private-operational-report.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const manageCandidate=async(userId:string,action:"pause"|"resume"|"run")=>{
    if(busy||mutationInFlight.current)return;
    if(action==="run"&&!window.confirm("Run preparation for this candidate? No application will be submitted. Entitlement, consent and existing safety guards still apply."))return;
    mutationInFlight.current=true;setBusy(true);setError("");setMessage("");
    try{if(action==="run"){const r=await agentApi.adminRun(userId);setMessage(r.runDisposition?"Run result: "+r.runDisposition:"Preparation request completed. Review the recorded run status.");}
      else{await agentApi.adminPause(userId,action==="pause");setMessage("Candidate pause status saved. Consent and subscription rules remain unchanged.");}await load();}
    catch(e){setError((e as Error).message);}
    finally{mutationInFlight.current=false;setBusy(false);}
  };
  const input =
    "w-full mt-1 p-2 rounded-lg border border-slate-700 bg-slate-900 text-white text-sm";
  return (
    <Card className="bg-slate-900/80 border-slate-800">
      <CardContent className="p-5 space-y-4">
        <div>
          <h3 className="text-lg font-bold text-white">
            Job ingestion pipeline
          </h3>
          <p className="text-sm text-slate-400">
            Add approved official Greenhouse or Lever boards. Imports retrieve
            public listings only; no applicant information is shared. Active boards refresh every six hours. Failed refreshes retry with backoff and never close listings. Only a complete successful refresh reconciles closed roles.
          </p>
        </div>
        <section className="space-y-3 border border-slate-700 rounded-xl p-4">
          <div className="flex flex-wrap justify-between gap-2 items-center">
            <div>
              <h4 className="font-semibold text-white">Application scheduler health</h4>
              <p className="text-xs text-slate-400">Preparation queue aggregates, not employer submission counts. Process occupancy is local to this server.</p>
            </div>
            <Button size="sm" variant="outline" disabled={busy} onClick={()=>load(true)} className="text-white border-slate-700">Refresh status</Button>
          </div>
          {healthError && <p role="status" className="text-xs text-amber-300">{healthError}</p>}
          {workflow&&<div className="rounded-lg border border-slate-700 p-4 space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h5 className="text-sm text-white font-semibold">Global workflow controls</h5><span className="text-xs text-slate-300">{workflow.paused?"Paused":"Running"} · {workflow.dryRun?"Dry-run only":"Authorized live mode armed"}</span></div>
            <p className="text-xs text-slate-400">Time zone: {workflow.timezone}. Daily submission safety cap: {workflow.dailySubmitLimit}. Minimum match/evidence alignment: {workflow.minimumMatchScore??70}/100. Global pause stops new automation work, not a request already dispatched. Dry-run validation never sends an application. {workflow.liveAllowed?"Server live mode is enabled.":"Live submission is disabled by server configuration."}</p>
            <label className="flex flex-wrap items-center gap-2 text-xs text-slate-300">Preparation interval <select value={workflow.runIntervalMinutes??60} disabled={busy} onChange={e=>configure({paused:workflow.paused,dryRun:workflow.dryRun,runIntervalMinutes:Number(e.target.value)})} className="rounded border border-slate-700 bg-slate-800 px-2 py-1">{[15,30,60,120,240,720,1440,...(![15,30,60,120,240,720,1440].includes(workflow.runIntervalMinutes??60)?[workflow.runIntervalMinutes!]:[])].map(n=><option key={n} value={n}>{n} minutes</option>)}</select></label><label className="flex flex-wrap items-center gap-2 text-xs text-slate-300">Minimum known match alignment <select value={workflow.minimumMatchScore??70} disabled={busy} onChange={e=>configure({paused:workflow.paused,dryRun:workflow.dryRun,minimumMatchScore:Number(e.target.value)})} className="rounded border border-slate-700 bg-slate-800 px-2 py-1">{[0,10,20,30,40,50,60,70,80,90,100].map(n=><option key={n} value={n}>{n}/100</option>)}</select></label><div className="flex gap-2 flex-wrap"><Button size="sm" variant="outline" className="text-white border-slate-700" disabled={busy} onClick={()=>configure({paused:!workflow.paused,dryRun:workflow.dryRun})}>{workflow.paused?"Resume globally":"Pause globally"}</Button>
            <Button size="sm" variant="outline" className={workflow.dryRun?"text-amber-300 border-amber-600":"text-white border-slate-700"} disabled={busy||(workflow.dryRun&&!workflow.liveAllowed)} onClick={()=>configure({paused:workflow.paused,dryRun:!workflow.dryRun})}>{workflow.dryRun?"Arm authorized live mode":"Enable dry-run safety"}</Button></div></div>}
          <div className="rounded-lg border border-slate-700 p-4 space-y-3">
            <h5 className="text-sm text-white font-semibold">Verified company identities</h5>
            <p className="text-xs text-slate-400">Only explicitly verified aliases of the same real employer can share a canonical company ID. Similar domains or names are not proof. The registry seals at first live reservation; later edits require an audited migration, not silent duplicate reassignment.</p>
            {aliasError&&<p role="alert" className="text-xs text-red-300">{aliasError}</p>}
            {identityRegistry&&<><p className="text-xs text-slate-300">{identityRegistry.sealed?"Sealed — no live identity mapping edits":"Open before first reservation"}</p>
            {identityRegistry.mappings.map(m=><p key={m.aliasCompanyId} className="text-xs text-slate-300 break-words">{m.aliasName} → {m.canonicalName} · {m.reason}</p>)}
            {!identityRegistry.sealed&&<div className="space-y-2"><label className="text-xs text-slate-300 block">Alias employer<select className="block w-full mt-1 p-2 rounded border border-slate-700 bg-slate-900 text-white" value={aliasId} onChange={e=>{setAliasId(e.target.value);setAliasConfirmed(false)}}><option value="">Choose verified company record</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="text-xs text-slate-300 block">Canonical employer<select className="block w-full mt-1 p-2 rounded border border-slate-700 bg-slate-900 text-white" value={canonicalId} onChange={e=>{setCanonicalId(e.target.value);setAliasConfirmed(false)}}><option value="">Choose canonical company record</option>{companies.filter(c=>c.id!==aliasId).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="text-xs text-slate-300 block">Auditable verification reason<input className="block w-full mt-1 p-2 rounded bg-slate-800 text-white border border-slate-700" value={aliasReason} onChange={e=>setAliasReason(e.target.value)} maxLength={500} placeholder="Explain verified same-employer identity"/></label>
            <label className="flex gap-2 text-xs text-slate-300 items-center"><input type="checkbox" checked={aliasConfirmed} onChange={e=>setAliasConfirmed(e.target.checked)}/>I verified both records represent the same employer.</label><Button size="sm" variant="outline" className="text-white" disabled={busy||!aliasConfirmed||!aliasId||!canonicalId||aliasId===canonicalId||!aliasReason.trim()} onClick={registerAlias}>Register explicit alias</Button></div>}</>}
          </div>
          <div className="rounded-lg border border-slate-700 p-4 space-y-3">
            <h5 className="text-sm text-white font-semibold">Operational Google Sheets synchronization</h5>
            <p className="text-xs text-slate-400">Authoritative database projection, private designated-owner workbook, separate candidate opt-in, no authentication secrets or resume URLs.</p>
            {sheetError&&<p role="alert" className="text-red-300 text-xs">{sheetError}</p>}
            {sheetStatus&&<><p className="text-sm text-slate-200">{sheetStatus.status} · {sheetStatus.rowCount} synchronized rows · {sheetStatus.consecutiveFailures} consecutive failures</p><p className="text-xs text-slate-400">Last success: {sheetStatus.lastSuccessAt?new Date(sheetStatus.lastSuccessAt).toLocaleString():"Not synchronized"}</p>{sheetStatus.lastError&&<p className="text-xs text-red-300">{sheetStatus.lastError}</p>}<Button size="sm" variant="outline" className="text-white" disabled={busy||!sheetStatus.configured} onClick={async()=>{try{await operationalSheetsApi.retry();setMessage("Reconciliation queued; no provider success claimed.");await load();}catch(e){setSheetError((e as Error).message)}}}>Queue reconciliation</Button></>}
          </div>
          <div className="rounded-lg border border-slate-700 p-4 space-y-3">
            <h5 className="text-sm text-white font-semibold">Candidate processing queue</h5>
            <p className="text-xs text-slate-400">First 100 persisted agent accounts. Pause and resume never override candidate consent or payment eligibility. Manual runs prepare only.</p>
            <input aria-label="Filter candidate by ID" placeholder="Filter by candidate ID" className="w-full p-2 rounded bg-slate-800 text-white border border-slate-700 text-sm" value={accountSearch} onChange={e=>setAccountSearch(e.target.value)}/>
            {accountError&&<p role="alert" className="text-red-300 text-xs">{accountError}</p>}
            {accounts.filter(a=>a.userId.toLowerCase().includes(accountSearch.toLowerCase())).map(a=><div key={a.userId} className="rounded-lg border border-slate-700 p-3 text-xs text-slate-300 space-y-2"><div className="font-mono break-all">{a.userId}</div><p>{a.paused?"Admin paused":a.enabled&&a.consent?"Candidate opted in":"Candidate paused / not opted in"} · {a.status}</p><p>Verified {a.verified} · uncertain {a.uncertain} · pending {a.pending}</p><p>Next run {a.nextRunAt?new Date(a.nextRunAt).toLocaleString():"Not scheduled"}</p><div className="flex gap-2 flex-wrap"><Button size="sm" variant="outline" className="text-white" disabled={busy} onClick={()=>manageCandidate(a.userId,a.paused?"resume":"pause")}>{a.paused?"Resume account":"Pause account"}</Button><Button size="sm" variant="outline" className="text-white" disabled={busy||a.paused||!a.enabled||!a.consent||workflow?.paused} onClick={()=>manageCandidate(a.userId,"run")}>Run preparation</Button><Button size="sm" variant="outline" className="text-white" disabled={busy} onClick={()=>openReport(a.userId)}>Application report</Button></div></div>)}
            {!accounts.length&&!accountError&&<p className="text-xs text-slate-400">No candidate agent accounts found.</p>}
          </div>
          <details className="rounded border border-slate-700 p-3 text-xs text-slate-300 space-y-2"><summary className="font-semibold text-white cursor-pointer">Record verified employer eligibility (optional)</summary><p>Open the actual posted description and verify every criterion. Unknown or incomplete evidence must stay review-only. This records an audited snapshot tied to the exact current description; it does not submit applications.</p>
            <label className="block">Current job ID<input className="block w-full rounded border border-slate-700 bg-slate-800 p-2" value={eligibilityJob} onChange={e=>setEligibilityJob(e.target.value)}/></label>
            <label className="block">Exact employer description excerpt<textarea className="block w-full rounded border border-slate-700 bg-slate-800 p-2" rows={3} value={eligibilityEvidence} onChange={e=>setEligibilityEvidence(e.target.value)}/></label>
            <label className="block">Structured criteria (JSON)<textarea className="block w-full rounded border border-slate-700 bg-slate-800 p-2 font-mono" rows={5} value={eligibilityJson} onChange={e=>setEligibilityJson(e.target.value)}/></label>
            <p>Supported keys: minimumExperienceYears, allowedAccountTypes, visaSponsorshipAvailable, allowedWorkAuthorizations, educationRequired / acceptedEducation, salaryPeriod, salaryCurrency, salaryMax, salaryMin, allEligibilityCriteriaStructured. Do not guess missing values.</p>
            <label className="flex gap-2"><input type="checkbox" checked={eligibilityAttested} onChange={e=>setEligibilityAttested(e.target.checked)}/> I verified these exact facts against this current employer posting.</label><Button size="sm" variant="outline" className="text-white" disabled={busy||!eligibilityAttested||!eligibilityJob.trim()||!eligibilityEvidence.trim()} onClick={recordEligibility}>Record verified criteria</Button>{eligibilityMessage&&<p>{eligibilityMessage}</p>}
          </details>
          {reportError&&<p className="text-xs text-red-300">{reportError}</p>}
          {accountReport&&<div className="border border-slate-700 rounded p-3 space-y-3 text-xs text-slate-300">
            <div className="flex justify-between items-center flex-wrap gap-2"><h5 className="font-semibold text-white">Candidate operational report · {accountReport.userId}</h5><div className="flex gap-2"><Button size="sm" variant="outline" className="text-white" onClick={exportReport}>Export private report</Button><Button size="sm" variant="outline" className="text-white" disabled={busy} onClick={()=>openReport(accountReport.userId,true)}>Reconcile saved receipts</Button><Button size="sm" variant="outline" className="text-white" onClick={()=>setAccountReport(null)}>Close</Button></div></div>
            <p>Subscription: {accountReport.entitlement.allowed?"Verified paid":"Not entitled"} · Monthly attempts {accountReport.usage.monthlyAttempted}/{accountReport.usage.monthlyLimit} · Verified {accountReport.usage.monthlyVerified} · Daily attempts {accountReport.usage.dailyAttempted}/{accountReport.usage.dailyLimit}</p>
            <p>Reconciliation checks existing durable receipts only; it cannot invent an employer confirmation or resend an uncertain application.</p>
            <div className="overflow-x-auto"><table className="w-full min-w-[660px] text-left"><thead><tr>{["Company","Position","Location/type","Status","Applied","Receipt"].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{accountReport.applications.map(a=><tr key={a.applicationId} className="border-t border-slate-700"><td className="p-2">{a.company??"Unknown"}</td><td className="p-2">{a.position??a.jobId??"Unknown"}</td><td className="p-2">{a.location??"—"} · {a.employmentType??"—"}</td><td className="p-2">{a.status}{a.recruiterStatus&&" · "+a.recruiterStatus+" (reported)"}</td><td className="p-2">{fmt(a.appliedAt)}</td><td className="p-2">{a.verificationReference??"—"}</td></tr>)}</tbody></table></div>
            <h5 className="font-semibold text-white">Run logs</h5>{accountReport.runs.map(r=><details key={r.id}><summary>{r.status} · {fmt(r.startedAt)} · {r.matched??0} matched</summary><p>{r.message}</p><ul className="ml-4 list-disc">{r.matchDecisions?.map((d,i)=><li key={i}>{d.jobId} · {d.state} · {d.reason}</li>)}</ul></details>)}</div>}
          {scheduler ? <>
            {scheduler.globalWorker&&<div className="text-xs text-slate-300 rounded border border-slate-700 p-2"><p>Shared worker: {scheduler.globalWorker.active?"Processing":"Idle"} · global capacity 1</p><p>Current candidate: {scheduler.globalWorker.currentUserId??"None"} · lease expires {fmt(scheduler.globalWorker.leaseExpiresAt)}</p><p>Last start: {fmt(scheduler.globalWorker.lastStartedAt)} · last finish: {fmt(scheduler.globalWorker.lastFinishedAt)}</p></div>}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {[["Due candidates",scheduler.due],["Retries scheduled",scheduler.retryScheduled],["Active in process",scheduler.processActive],["Process worker limit",scheduler.processConcurrencyLimit]].filter(([,value])=>typeof value==="number").map(([name,value])=><div key={name} className="border border-slate-700 rounded-lg p-2"><p className="text-xs text-slate-400">{name}</p><p className="font-bold text-white text-lg">{value}</p></div>)}
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-slate-300">
              {Object.entries(scheduler.pipelineStates ?? {}).map(([state,count])=><span key={state} className="bg-slate-800 rounded px-2 py-1">{state.replaceAll("_"," ").toLowerCase()}: {count}</span>)}
            </div>
          </>:<p className="text-xs text-slate-400">No scheduler snapshot available yet.</p>}
        </section>
        {error && (
          <p role="alert" className="text-sm text-rose-400">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm text-cyan-300">
            {message}
          </p>
        )}
        <form className="grid md:grid-cols-4 gap-3" onSubmit={create}>
          <label className="text-xs text-slate-300">
            Company
            <select
              className={input}
              required
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
            >
              <option value="">Select company</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-300">
            Provider
            <select
              className={input}
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
            >
              <option>GREENHOUSE</option>
              <option>LEVER</option>
            </select>
          </label>
          <label className="text-xs text-slate-300">
            Official board URL
            <input
              className={input}
              type="url"
              value={boardUrl}
              onChange={(e) => setBoardUrl(e.target.value)}
              required
              placeholder="https://jobs.lever.co/company"
            />
          </label>
          <Button
            type="submit"
            disabled={busy || !companyId}
            className="self-end"
          >
            Add source
          </Button>
        </form>
        <div className="divide-y divide-slate-800">
          {sources.length === 0 ? (
            <p className="text-sm text-slate-400 py-3">
              No sources configured yet.
            </p>
          ) : (
            sources.map((s) => (
              <div
                className="flex flex-wrap items-center justify-between gap-3 py-3"
                key={s.id}
              >
                <div>
                  <p className="text-sm font-semibold text-white">
                    {s.company.name} · {s.provider}
                  </p>
                  <p className="text-xs text-slate-400">{s.boardUrl}</p>
                  <p className="text-xs text-slate-400">
                    State: {s.lastStatus || s.logs[0]?.status || "Not run"}{s.stale ? " · Stale listings hidden" : ""} ·{" "}
                    {s.logs[0]?.jobsAdded ?? 0} new ·{" "}
                    {s.logs[0]?.jobsUpdated ?? 0} refreshed · {s.logs[0]?.jobsClosed ?? 0} closed
                    {typeof s.logs[0]?.jobsChanged === "number" && typeof s.logs[0]?.jobsUnchanged === "number" ? ` · ${s.logs[0].jobsChanged} changed / ${s.logs[0].jobsUnchanged} unchanged` : ""}
                  </p>
                  <p className="text-xs text-slate-400">Last attempt: {fmt(s.lastRunAt)} · Last successful refresh: {fmt(s.lastSuccessAt)} · Next scheduled due: {fmt(s.nextRunAt)}</p>
                  {s.isActive && sourceAvailable(s)>clock && <p className="text-xs text-amber-300">{timestamp(s.leaseUntil)>clock ? "Refresh lease active" : s.lastStatus==="FAILED" && timestamp(s.nextRunAt)>clock ? "Waiting for retry backoff" : "Refresh cooldown"} · next manual eligibility in {remaining(sourceAvailable(s),clock)}</p>}
                  {s.logs[0]?.errorMessage && <p className="text-xs text-amber-300">{s.logs[0].errorMessage} ({s.failureCount || 0} consecutive failures)</p>}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-white border-slate-700"
                  onClick={() => run(s.id)}
                  disabled={busy || !s.isActive || sourceAvailable(s)>clock}
                >
                  Refresh now
                </Button>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
