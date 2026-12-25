import {Link,useLocation} from 'react-router-dom';
import {Card} from '@/components/ui/Card';
import {ROUTES} from '@/config/appConfig';
import {useAuthStore} from '@/store/authStore';
export default function AutomationUpgrade({compact=false}:{compact?:boolean}) {
 const user=useAuthStore(s=>s.user);const path=useLocation().pathname;
 return <Card className="p-5 md:p-6 border-primary/30 bg-gradient-to-br from-primary/10 to-transparent space-y-4">
  <div className="flex flex-wrap justify-between gap-4 items-start"><div className="max-w-2xl"><p className="text-xs uppercase tracking-widest font-bold text-primary">Save time with paid automation</p><h2 className="text-xl md:text-2xl font-extrabold mt-1">Let ApplyOne organize your applications</h2><p className="text-sm mt-2 text-text-secondary-light dark:text-text-secondary-dark">Set your skills, preferred location and target roles once. The background agent matches verified openings, prepares applications, prevents repeated company submissions and tracks confirmed outcomes.</p></div><Link to={user?ROUTES.SUBSCRIPTIONS:path==='/job-application-automation'?'/#pricing':'/job-application-automation'} className="inline-flex rounded-lg bg-primary px-4 py-3 text-white text-sm font-bold">Try automation from ₹12/day →</Link></div>
  {!compact&&<div className="grid sm:grid-cols-3 gap-3 text-sm"><div className="rounded-lg border p-3"><strong>1. Choose a plan</strong><p className="mt-1">Secure payment unlocks agent access when checkout is available.</p></div><div className="rounded-lg border p-3"><strong>2. Confirm preferences</strong><p className="mt-1">Add your résumé, skills, consent and matching criteria.</p></div><div className="rounded-lg border p-3"><strong>3. Review progress</strong><p className="mt-1">Supported, authorized submissions are recorded; other forms need your review.</p></div></div>}
  <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Manual applications stay free. Automation does not guarantee a job, interview or number of submissions. Checkout availability is shown on the billing page.</p>
 </Card>;
}
