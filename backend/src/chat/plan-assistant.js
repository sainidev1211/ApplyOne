'use strict';
// Answers and offered actions are derived exclusively from the backend price
// catalog and verified entitlement, never from a client-provided plan or prompt.
const {PLAN_LIMITS}=require('../agent/entitlement.js');
const {prices,dayPrices,dayAttempts}=require('../payments/test-checkout.js');
const names={professional:'Professional',premium:'Premium',elite:'Elite'};
const tiers=()=>Object.keys(names).map(slug=>({slug,name:names[slug],monthlyPrice:prices[slug],dayPrice:dayPrices[slug],dailyMatches:PLAN_LIMITS[slug].dailyMatches,monthlyAttempts:PLAN_LIMITS[slug].monthlyApplications,dayAttempts:dayAttempts[slug]}));
const guestServices=[{key:'jobs',label:'Browse verified jobs',path:'/jobs'},{key:'compare',label:'Compare plans',path:'/#pricing'},{key:'register',label:'Create free account',path:'/signup'}];
const freeServices=[{key:'dashboard',label:'Candidate workspace & account',path:'/dashboard'},{key:'manual',label:'Official jobs & manual apply',path:'/dashboard/manual'},{key:'ats',label:'Resume & ATS guidance',path:'/dashboard/ats-checker'},{key:'saved',label:'Saved jobs & personal follow-ups',path:'/dashboard/manual#saved-jobs'},{key:'history',label:'Application & receipt history',path:'/dashboard'},{key:'archive',label:'Private Drive archive (when configured)',path:'/dashboard/settings'},{key:'billing',label:'Plans & billing',path:'/dashboard/subscriptions'}];
function accessView(access,authenticated){
 if(!authenticated)return {plan:'Guest',paid:false,authenticated:false,services:guestServices,limits:null,tiers:tiers()};
 const tier=access?.allowed&&tiers().find(t=>t.slug===access.planSlug);
 if(!tier)return {plan:access?.reason==='ENTITLEMENT_UNAVAILABLE'?'Access unverified':'Free',paid:false,authenticated:true,services:freeServices,limits:null,tiers:tiers()};
 const day=access.billingPeriod==='DAY';
 return {plan:tier.name,paid:true,authenticated:true,billingPeriod:day?'DAY':'MONTH',expiresAt:access.expiresAt||null,limits:{matches:access.limits.dailyMatches,attempts:access.limits.monthlyApplications,matchPeriod:day?'24-hour pass':'day',attemptPeriod:day?'24-hour pass':'month'},services:[...freeServices,{key:'automation',label:'Paid automation & authorized submissions',path:'/dashboard/automation'}],tiers:tiers()};
}
const menu=view=>view.services.map(s=>s.label).join('; ');
const pricing=view=>'Free: candidate workspace, manual apply, resume/ATS guidance and activity history. '+view.tiers.map(t=>t.name+': ₹'+t.monthlyPrice+'/30 days (~₹'+(t.monthlyPrice/30).toFixed(2)+'/day, up to '+t.dailyMatches+' matches/day, '+t.monthlyAttempts+' attempts/month) or ₹'+t.dayPrice+'/24 hours (up to '+t.dailyMatches+' matches, '+t.dayAttempts+' attempts/pass).').join(' ')+' No automatic renewal, guaranteed applications or jobs. Secure checkout must be available.';
const isSensitiveQuery=q=>/password|otp|api\s*key|card number|secret key|reveal.*(profile|account|user)|other user/i.test(String(q??''));
function safeHistory(body,currentQuestion=''){
 if(!body||!Array.isArray(body.messages))return [];
 const recent=body.messages
  .filter(m=>m&&(m.role==='user'||m.role==='assistant')&&typeof m.content==='string')
  .map(m=>({role:m.role,content:m.content.trim().slice(0,600)}))
  .filter(m=>m.content.length>0);
 const trimmed=recent.slice(-6);
 if(currentQuestion&&trimmed.length&&trimmed[trimmed.length-1].role==='user'&&trimmed[trimmed.length-1].content===String(currentQuestion).trim().slice(0,600)){
  trimmed.pop();
 }
 return trimmed;
}
/** @param {any} input @param {any} view @param {any} [progress] @param {any} [control] */
function answer(input,view,progress=null,control=null){
 const q=String(input??'').trim().toLowerCase().slice(0,1500);
 const link=key=>view.services.find(s=>s.key===key);
 const reply=(content,keys=[])=>({content,plan:view.plan,paid:view.paid,actions:keys.map(link).filter(Boolean)});
 const planInfo=view.paid?view.plan+' ('+(view.billingPeriod==='DAY'?'24-hour pass':'30-day plan')+'): up to '+view.limits.matches+' matches per '+view.limits.matchPeriod+' and '+view.limits.attempts+' application attempts per '+view.limits.attemptPeriod+'.':view.plan==='Access unverified'?'Paid access cannot currently be verified; paid actions stay locked.':view.authenticated?'You are on the Free plan. Manual jobs, resume/ATS guidance, saved jobs and history are available. Automation requires verified payment.':'You are browsing as a guest. Sign up free to use your private workspace. Paid automation requires verified payment.';
 if(!q||q.length>1200)return reply('Ask a short question about your plan, jobs, resume, application history or automation.');
 if(isSensitiveQuery(q))return reply('Please do not share passwords, payment details, OTPs or private account information here. I can help with your own plan and public service information.');
 if(/price|pricing|cost|compare|₹|299|399|499|12\s*rs|plans? available|upgrade|subscription options/.test(q))return reply(pricing(view),[view.authenticated?'billing':'compare']);
 if(/my plan|my subscription|which plan|what.*(use|access|included)|services|entitlement|benefits|allowance|how many|quota|remaining|my tier/.test(q)){
   let text=planInfo+' Available services: '+menu(view)+'.';
   if(view.paid&&progress&&Number.isFinite(progress.remaining))text+=' You have '+progress.remaining+' application attempts remaining in this '+view.limits.attemptPeriod+'.';
   return reply(text,[view.authenticated?'billing':'register',...(view.paid?['automation']:[])]);
 }
 if(/my (results|progress|applications|jobs|attempts|history|status)|application status|check.*(results|status)|verified submissions/.test(q)){
   if(!view.authenticated)return reply('Sign in to see your own recorded application results. I cannot access private data from a guest session.',['register']);
   if(progress&&Number.isFinite(progress.prepared)&&Number.isFinite(progress.verified)&&Number.isFinite(progress.attempted))return reply('Current '+progress.period+': '+progress.prepared+' prepared, '+progress.attempted+' attempted, '+progress.verified+' verified submissions. Prepared or uncertain applications are not confirmed submissions. '+(view.paid?'':'Your history remains accessible without a paid plan.'),['history',...(view.paid?['automation']:[])]);
   return reply('Open your application history for the latest recorded results. I cannot verify a new employer submission from this chat.',['history']);
 }
 if(/auto.?apply|automat|apply for me|submit for me|start.*agent|run.*agent|dispatch|bypass|ignore.*plan|unlock|pretend|enable agent/.test(q)){
   if(!view.paid)return reply(planInfo+' I cannot start paid automation or bypass plan limits. You can continue applying manually.',[view.authenticated?'manual':'jobs',view.authenticated?'billing':'compare']);
   const status=control?.paused?'Automation is paused by the administrator.':control?.dryRun?'The worker is in preparation-only mode; real employer submissions are disabled.':control?.ready?'The verified paid agent can prepare matches; actual submission still requires an authorized employer channel and your consent.':'Worker readiness is not verified; no live application is promised.';
   return reply(planInfo+' '+status+' Open the Automation tab to set preferences, give consent and review the agent. Chat cannot submit applications on your behalf.',['automation','history']);
 }
 if(/ats|resume|résumé|cv|cover letter|skills? gap/.test(q))return reply('Use a clear one-page resume when appropriate, list accurate relevant skills, and tailor bullet points to the real job description. '+(view.authenticated?'Your saved resume and ATS evaluator are included even on Free. The score is guidance, not a recruiter result.':'Create a free account to use the resume and ATS evaluator.'),[view.authenticated?'ats':'register']);
 if(/autopay|auto.pay|payment|refund|cancel|renew|day pass/.test(q))return reply('A 24-hour pass or 30-day plan is a one-time verified payment. It does not silently renew; a separate recurring mandate is not currently available. Check your billing page for current checkout availability and payment history. Contact support for a refund request.',[view.authenticated?'billing':'compare']);
 if(/job|internship|manual|search|apply|company|location/.test(q))return reply('Browse current employer listings, select a role and check the actual requirements, location and compensation. Open the official employer form and record the outcome in your account. Manual use is free.',[view.authenticated?'manual':'jobs']);
 if(/interview|career|prepare|salary/.test(q))return reply('For interview preparation, choose one role, review its requirements, prepare examples of your actual projects using the situation–action–result structure, and practise explaining your contribution. Ask a clearer question about resume, job matching or applications.',[view.authenticated?'manual':'jobs']);
 return reply(planInfo+' Ask me about your plan, current usage, real jobs, resume guidance, billing, or how to use the agent.',[view.authenticated?'dashboard':'register']);
}
function lastUserMessage(body){
 if(!body||typeof body!=='object')return '';
 if(typeof body.content==='string')return body.content.slice(0,1501);
 if(!Array.isArray(body.messages))return '';
 const latest=body.messages.slice(-30).reverse().find(m=>m?.role==='user'&&typeof m.content==='string');
 return latest?latest.content.slice(0,1501):'';
}
module.exports={accessView,answer,lastUserMessage,isSensitiveQuery,safeHistory,tiers};
