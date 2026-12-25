import {Container} from '@/components/ui/Container';
import {Card} from '@/components/ui/Card';
import {Link} from 'react-router-dom';
const examples=[
 {title:'For a college student in Jaipur',text:'Save your profile and preferred internship location. Use the agent to prepare suitable matches while spending your time on coursework.'},
 {title:'For a fresher in Bengaluru',text:'Keep one application history across employers. Review the real role requirements and avoid sending the same company repeated applications.'},
 {title:'For a career starter in Gurugram',text:'Use free manual browsing first. Choose paid automation when the service is available and the time savings are worth it.'},
];
export function Reviews(){
 return <section className="py-14 bg-bg-alt-light dark:bg-bg-alt-dark"><Container className="max-w-5xl space-y-5"><header><p className="text-xs font-bold uppercase tracking-widest text-primary">Illustrative use cases · not testimonials</p><h2 className="text-3xl font-extrabold">How ApplyOne can help Indian job seekers</h2><p className="text-sm mt-2">These examples explain the intended workflow; they are not verified hiring outcomes or customer reviews.</p></header><div className="grid md:grid-cols-3 gap-4">{examples.map(e=><Card key={e.title} className="p-5 space-y-2"><h3 className="font-bold">{e.title}</h3><p className="text-sm">{e.text}</p></Card>)}</div><p className="text-sm">Used the platform? Share honest feedback in your dashboard. We publish real feedback only with permission.</p><Link to="/job-application-automation" className="font-semibold text-primary underline">See exactly how automation works →</Link></Container></section>;
}
