import { useEffect, useState } from 'react';
import { Link,useSearchParams } from 'react-router-dom';
import {previewTiers,dailyCost} from '@/config/pricing';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { subscriptionsApi, paymentsApi, agentApi, type AgentEntitlement, type AgentState } from '@/services/api/apiClient';
import { toast } from '@/store/toastStore';
import { ROUTES } from '@/config/appConfig';
type CheckoutPlan={id:string;slug?:string;name:string;amount:number;currency:string;billingPeriod:'DAY'|'MONTH'};
type CheckoutConfig={enabled:boolean;mode:string;reason:string;plans:CheckoutPlan[]};
type RazorpayResult={razorpay_payment_id:string;razorpay_order_id:string;razorpay_signature:string};
type RazorpayInstance={open:()=>void;on:(event:string,handler:(response?:{error?:{description?:string}})=>void)=>void};
type RazorpayFactory=new (options:Record<string,unknown>)=>RazorpayInstance;
const getRazorpay=()=> (window as Window&{Razorpay?:RazorpayFactory}).Razorpay;
let razorpayScriptPromise:Promise<RazorpayFactory>|undefined;
async function loadCheckout():Promise<RazorpayFactory>{
  const found=getRazorpay();if(found)return found;
  if(!razorpayScriptPromise){
    razorpayScriptPromise=new Promise<RazorpayFactory>((resolve,reject)=>{
      const existing=document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
      if(existing)existing.remove();
      const script=document.createElement('script');script.src='https://checkout.razorpay.com/v1/checkout.js';script.async=true;
      const timer=window.setTimeout(()=>{script.remove();reject(new Error('Razorpay checkout did not load.'))},12000);
      script.onload=()=>{clearTimeout(timer);const factory=getRazorpay();if(factory)resolve(factory);else{script.remove();reject(new Error('Checkout is unavailable.'))}};
      script.onerror=()=>{clearTimeout(timer);script.remove();reject(new Error('Razorpay checkout is unavailable.'))};
      document.head.appendChild(script);
    }).catch((err)=>{razorpayScriptPromise=undefined;throw err;});
  }
  return razorpayScriptPromise;
}
const formatDate=(date?:string)=>date?new Date(date).toLocaleDateString():'—';
export default function Subscriptions(){
  const [params,setParams]=useSearchParams();const selected=previewTiers.find(t=>t.id===params.get('plan'));
  const period=params.get('period')==='day'?'DAY':'MONTH',isDay=period==='DAY';
  const [payments,setPayments]=useState<any[]>([]),[subscription,setSubscription]=useState<any>(null),[busy,setBusy]=useState(true),[error,setError]=useState('');
  const [entitlement,setEntitlement]=useState<AgentEntitlement|null>(null);const [agent,setAgent]=useState<AgentState|null>(null);
  const [checkout,setCheckout]=useState<CheckoutConfig|null>(null),[checkoutError,setCheckoutError]=useState(''),[checkingOut,setCheckingOut]=useState(false),[checkoutNotice,setCheckoutNotice]=useState('');
  async function refresh(){setBusy(true);setError('');setCheckoutError('');const [p,s,c,a]=await Promise.allSettled([paymentsApi.getHistory(),subscriptionsApi.getCurrent(),paymentsApi.checkoutConfig(),agentApi.get()]);if(p.status==='fulfilled')setPayments(Array.isArray(p.value)?p.value:[]);else setError('Payment history could not be loaded.');setSubscription(s.status==='fulfilled'?s.value:null);setEntitlement(a.status==='fulfilled'?a.value.entitlement??null:null);setAgent(a.status==='fulfilled'?a.value:null);if(c.status==='fulfilled')setCheckout(c.value);else{setCheckout(null);setCheckoutError(c.reason instanceof Error?c.reason.message:'Checkout availability could not be verified.');}setBusy(false);}
  useEffect(()=>{refresh();},[]);
  const cancel=async()=>{if(!window.confirm('Cancel paid automation access now? Your existing history and free manual tools remain available.'))return;setBusy(true);try{await subscriptionsApi.cancel({reason:'User requested cancellation via dashboard'});toast.success('Cancellation requested');await refresh();}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
  const startCheckout=async(plan:CheckoutPlan)=>{
    if(checkingOut||!checkout?.enabled||entitlement?.allowed)return;
    const duration=plan.billingPeriod==='DAY'?'24 hours':'30 days';
    const isTest=checkout.mode==='TEST';
    if(!isTest&&checkout.mode!=='LIVE')return;
    if(!window.confirm(isTest?'Start a Razorpay TEST payment only? No actual charge or paid entitlement.':`Pay ₹${plan.amount/100} for ${duration} of ${plan.name} automation? One-time payment, no automatic renewal. Employer submission availability and consent rules apply; no job guarantee.`))return;
    setCheckingOut(true);setCheckoutNotice('');
    try{
      const Razorpay=await loadCheckout();
      const order=await paymentsApi.createSession({planId:plan.id,provider:'RAZORPAY',billingPeriod:plan.billingPeriod,successUrl:window.location.href,cancelUrl:window.location.href});
      if(order.testMode!==isTest||!(isTest?/^rzp_test_[A-Za-z0-9]+$/:/^rzp_live_[A-Za-z0-9]+$/).test(order.keyId)||order.billingPeriod!==plan.billingPeriod||order.amount!==plan.amount||order.currency!=='INR'||!/^order_[A-Za-z0-9]+$/.test(order.orderId))throw new Error('Checkout configuration mismatch.');
      const widget=new Razorpay({key:order.keyId,amount:order.amount,currency:'INR',name:isTest?'ApplyOne test checkout':'ApplyOne',description:plan.name+(isTest?' — test only':' — '+duration+', no auto-renew'),order_id:order.orderId,
        handler:async(result:RazorpayResult)=>{
          try{const verification=await paymentsApi.verifyRazorpay(result);
            if(verification.status!==(isTest?'TEST_CAPTURED':'SUCCESS')||verification.testMode!==isTest)throw new Error('Capture not confirmed.');
            setCheckoutNotice(isTest?'Test capture verified. No real charge or paid entitlement.':`Payment verified. Your ${duration} of paid access is ready; open automation to set preferences and authorize the agent.`);await refresh();
          }catch(e){setCheckoutNotice((e as Error).message+' Refresh payment records to check status.');}finally{setCheckingOut(false)}
        },
        modal:{ondismiss:()=>{setCheckingOut(false);setCheckoutNotice('Checkout closed. No payment confirmed. Refresh records to check status.')}}});
      widget.on('payment.failed',(resp)=>{const detail=resp?.error?.description;setCheckoutNotice(detail?`Payment failed: ${detail} No payment confirmed. You can retry or close checkout.`:'Payment failed. No payment confirmed. You can retry in the same checkout or close it.');});
      widget.open();
    }catch(e){setCheckoutNotice((e as Error).message);setCheckingOut(false);}
  };
  const active=entitlement?.allowed===true,activeDay=entitlement?.billingPeriod==='DAY';
  const selectPeriod=(value:'day'|'month')=>{const next=new URLSearchParams(params);next.set('period',value);setParams(next);};
  const usage=agent?.workflow?.usage;
  return <div className="space-y-6 max-w-5xl mx-auto text-left">
   <header><p className="text-xs font-bold uppercase tracking-widest text-primary">Try it without a monthly commitment</p><h1 className="text-3xl md:text-4xl font-extrabold mt-1">Your automation plans</h1><p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-2">Start with 24 hours, see actual matches and application activity, then choose whether to continue. Manual applications and account access stay free.</p></header>
   <Card className="p-5 space-y-3 border-primary/30"><h2 className="text-lg font-bold">Your access & results</h2><p role="status" className="text-sm">{busy?'Checking subscription…':active?`Active ${activeDay?'24-hour pass':'30-day plan'} · ${entitlement?.planSlug}`:entitlement?.reason==='PAID_SUBSCRIPTION_REQUIRED'?'No active paid access. Choose a pass or plan below.':'Access could not be verified.'}</p>{active&&entitlement?.expiresAt&&<p className="text-sm font-semibold">Ends {new Date(entitlement.expiresAt).toLocaleString()} · no automatic charge</p>}{active&&agent&&usage&&<div className="grid sm:grid-cols-3 gap-3">{[[activeDay?'Prepared this pass':'Prepared today',agent.todayPrepared],[activeDay?'Verified this pass':'Verified this month',usage.monthlyVerified],[activeDay?'Attempts remaining this pass':'Attempts remaining this month',Math.max(0,usage.monthlyLimit-usage.monthlyAttempted-usage.monthlyReserved)]].map(([label,v])=><div className="rounded-xl border p-3" key={String(label)}><p className="text-xs">{label}</p><p className="font-extrabold text-2xl">{v}</p></div>)}</div>}{agent?.lastDayPass&&!activeDay&&<div className="rounded-xl bg-bg-alt-light dark:bg-bg-alt-dark border p-4 space-y-2"><h3 className="font-bold">Your last 24-hour pass results</h3><p className="text-xs">{agent.lastDayPass.status} · {new Date(agent.lastDayPass.startsAt).toLocaleString()} – {new Date(agent.lastDayPass.expiresAt).toLocaleString()}</p><div className="grid grid-cols-3 gap-3 text-sm">{[["Prepared",agent.lastDayPass.prepared],["Attempts",agent.lastDayPass.attempted],["Verified submissions",agent.lastDayPass.verified]].map(([label,value])=><div key={String(label)}><p className="text-xs">{label}</p><p className="text-xl font-bold">{value}</p></div>)}</div><p className="text-xs">From your actual agent and employer receipt records, not estimated results.</p></div>}{subscription&&!active&&subscription.expiresAt&&<p className="text-sm">Last recorded plan: {subscription.plan?.name||'Automation'} · ended {formatDate(subscription.expiresAt)}. Your existing application history remains available.</p>}<div className="flex flex-wrap gap-3"><Link to={ROUTES.AUTOMATION} className="rounded-lg bg-primary px-4 py-3 font-bold text-white text-sm">{active?'Open your agent & results':'View agent history and results'}</Link><Link to={ROUTES.MANUAL_APPLY} className="rounded-lg border px-4 py-3 font-semibold text-sm">Browse jobs free</Link>{active&&<Button variant="outline" onClick={cancel} disabled={busy}>Cancel access</Button>}</div><p className="text-xs">Prepared applications, attempted submissions and verified employer receipts are distinct. No guaranteed placement or interview.</p></Card>
   <section className="space-y-4"><div className="flex flex-wrap items-center gap-2"><Button variant={isDay?'primary':'outline'} onClick={()=>selectPeriod('day')}>24-hour pass</Button><Button variant={isDay?'outline':'primary'} onClick={()=>selectPeriod('month')}>30-day plan</Button></div><p className="text-sm">{isDay?'One payment. Exactly 24 hours from verified payment. A small pass to evaluate real results.':'Save compared with buying a pass every day. One payment covers 30 days, with no automatic renewal.'}</p>
   {!checkout?.enabled&&!busy&&<p role="status" className="rounded-lg border p-3 text-sm">{checkout?.reason||checkoutError||'Secure checkout is not available yet. No payment will be taken.'}</p>}
   {active&&<p className="text-sm font-semibold">Your current plan is active. Use the time you already paid for; buy another only after expiry.</p>}
   <div className="grid md:grid-cols-3 gap-4">{previewTiers.map(tier=>{const option=checkout?.plans.find(p=>(p.slug?.toLowerCase()===tier.id||p.name.toLowerCase()===tier.name.toLowerCase())&&p.billingPeriod===period);return <Card key={tier.id} className={'p-5 space-y-3 '+(selected?.id===tier.id?'border-primary ring-1 ring-primary/40':'')}><h3 className="font-bold text-xl">{tier.name}</h3><div><span className="text-3xl font-extrabold">₹{isDay?tier.dayPrice:tier.monthlyPrice}</span><span className="text-sm"> / {isDay?'24 hours':'30 days'}</span></div>{!isDay&&<p className="text-xs text-primary">Approx. ₹{dailyCost(tier.monthlyPrice)} per day</p>}<ul className="text-sm space-y-2"><li>✓ Up to {tier.dailyMatches} matches {isDay?'per pass':'per day'}</li><li>✓ Up to {isDay?tier.dayAttempts:tier.monthlyApplications} application attempts {isDay?'per pass':'per month'}</li><li>✓ Duplicate protection and actual activity history</li><li>✓ Explicit consent for supported applications</li></ul><Button className="w-full" disabled={busy||checkingOut||!checkout?.enabled||!option||active} onClick={()=>option&&startCheckout(option)}>{checkout?.mode==='TEST'?'Test checkout':isDay?'Buy 24-hour pass':'Buy 30-day plan'}</Button></Card>})}</div></section>
   {checkoutNotice&&<p role="status" className="rounded-lg border p-3 text-sm">{checkoutNotice}</p>}
   <Card className="p-5 space-y-2"><h2 className="font-bold">Continue only if it is useful to you</h2><p className="text-sm">A day pass never creates a recurring mandate. Auto-pay requires a separate, supported Razorpay authorization with the amount, schedule and cancellation terms shown before approval. Auto-pay is not yet available; renew manually when your paid access expires.</p></Card>
   <Card className="p-5 space-y-3"><div className="flex justify-between items-center"><h2 className="font-bold">Payment records</h2><Button variant="outline" onClick={refresh} disabled={busy}>Refresh</Button></div>{error&&<p role="alert" className="text-red-600 text-sm">{error}</p>}{busy?<p role="status" className="text-sm">Loading records…</p>:payments.length===0?<p className="text-sm">No payment records found.</p>:<div className="divide-y divide-border-light dark:divide-border-dark">{payments.map((p,i)=><div key={p.id||p._id||i} className="flex justify-between gap-2 p-3 text-sm"><span>{p.plan?.name||'Historical payment'} · {p.billingPeriod==='DAY'?'24-hour pass':'30-day plan'} · {formatDate(p.paidAt||p.createdAt)}</span><span>{p.currency||'INR'} {p.amount} · {p.testMode?'TEST — ':''}{p.status}</span></div>)}</div>}</Card>
  </div>;
}
