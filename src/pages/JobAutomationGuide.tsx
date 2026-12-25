import {Link} from 'react-router-dom';
import {SEO} from '@/components/shared/SEO';
import {Container} from '@/components/ui/Container';
import {Card} from '@/components/ui/Card';
import AutomationUpgrade from '@/components/shared/AutomationUpgrade';
import {automationGuide} from '@/data/automationGuide';
export default function JobAutomationGuide(){
 return <><SEO title={automationGuide.title} description={automationGuide.description} canonical={'https://www.applyone.co.in'+automationGuide.path}/><Container className="max-w-5xl py-12 md:py-20 space-y-8">
 <header className="space-y-4"><p className="text-xs uppercase tracking-widest font-bold text-primary">ApplyOne · India job search</p><h1 className="text-3xl md:text-5xl font-extrabold">{automationGuide.title}</h1><p className="text-lg text-text-secondary-light dark:text-text-secondary-dark">{automationGuide.description}</p><div className="flex flex-wrap gap-3"><Link to="/#pricing" className="rounded-lg bg-primary text-white font-semibold px-5 py-3">Compare automation plans</Link><Link to="/jobs" className="rounded-lg border px-5 py-3 font-semibold text-primary">Browse real jobs free</Link></div></header>
 <div className="grid gap-4">{automationGuide.sections.map(section=><Card key={section.heading} className="p-6 space-y-2"><h2 className="text-xl font-bold">{section.heading}</h2><p className="leading-relaxed text-text-secondary-light dark:text-text-secondary-dark">{section.body}</p></Card>)}</div><AutomationUpgrade/>
 </Container></>;
}
