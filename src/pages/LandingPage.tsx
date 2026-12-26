import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUpRight, BriefcaseBusiness, Check, ChevronDown, ClipboardList, FileText, LockKeyhole, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { SEO } from '@/components/shared/SEO';
import { StructuredData } from '@/components/shared/StructuredData';
import { ROUTES } from '@/config/appConfig';
import { previewTiers, dailyCost } from '@/config/pricing';
import { useAuthStore } from '@/store/authStore';
import './LandingPage.css';

const sections = [
  { id: 'intro', label: 'Overview' },
  { id: 'features', label: 'How it works' },
  { id: 'pricing', label: 'Plans' },
  { id: 'resources', label: 'Resources' },
] as const;

const steps = [
  { icon: FileText, number: '01', label: 'Build your profile', note: 'Add your résumé, skills and preferences.' },
  { icon: Search, number: '02', label: 'Find the right roles', note: 'Browse employer listings and prepare relevant applications.' },
  { icon: ClipboardList, number: '03', label: 'Track every step', note: 'Review saved roles, application status and verified receipts.' },
];

const questions = [
  { q: 'Is ApplyOne free to use?', a: 'Yes. Browse jobs, save your résumé, use ATS guidance and organize manual applications without a paid plan.' },
  { q: 'How does automation work?', a: 'With an active verified paid plan, matching and preparation follow your preferences and limits. External applications require an authorized channel, your consent and eligibility. Checkout and live automation depend on service availability.' },
  { q: 'Do day passes renew automatically?', a: 'No. A day pass lasts 24 real hours from verified payment (not just until midnight) and never converts to a monthly plan. Monthly plans last 30 days. There is no automatic renewal.' },
];

function WorkspacePreview() {
  return (
    <div className="ao-preview" aria-label="Illustration of the ApplyOne career workspace">
      <div className="ao-preview-header"><div className="ao-brand-mark"><img src="/logo.png" alt="" /></div><div><strong>Your workspace</strong><small>Product preview</small></div><span className="ao-preview-pill"><span /> Private</span></div>
      <div className="ao-preview-main">
        <div className="ao-preview-overline">YOUR NEXT STEP</div><h3>Make progress, together.</h3>
        <div className="ao-preview-progress" aria-hidden="true"><span /></div>
        {[
          { icon: FileText, title: 'Profile & résumé', note: 'Start with your essentials', state: 'Set up' },
          { icon: BriefcaseBusiness, title: 'Relevant opportunities', note: 'Browse employer listings', state: 'Explore' },
          { icon: ClipboardList, title: 'Application history', note: 'Your activity, organized', state: 'Review' },
        ].map(({icon: Icon,title,note,state}) => <div className="ao-preview-row" key={title}><span className="ao-row-icon"><Icon size={21} /></span><div><strong>{title}</strong><small>{note}</small></div><span className="ao-row-label">{state}</span></div>)}
      </div>
      <div className="ao-preview-bottom"><ShieldCheck size={18} /> You're in control of your applications.</div>
      <div className="ao-preview-float"><span><Check size={19} /></span><div><strong>One profile.</strong><small>Less repetitive work.</small></div></div>
    </div>
  );
}

export default function LandingPage() {
  const user = useAuthStore((s) => s.user);
  const [period, setPeriod] = useState<'month' | 'day'>('month');
  const [active, setActive] = useState<string>('intro');
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id);
    }, { rootMargin: '-25% 0px -45% 0px' });
    sections.forEach(({id}) => { const el = document.getElementById(id); if (el) observer.observe(el); });
    return () => observer.disconnect();
  }, []);
  const start = user ? ROUTES.DASHBOARD : ROUTES.SIGNUP;
  return (
    <>
      <SEO title="Job Application Automation in India for Students and Freshers" description="Find relevant Indian jobs and internships, organize manual applications and explore paid application matching and preparation with ApplyOne." canonical="https://www.applyone.co.in/" />
      <StructuredData />
      <div className="applyone-landing">
        <nav className="ao-slide-nav" aria-label="Homepage sections">
          {sections.map(s => <a key={s.id} href={'#' + s.id} aria-label={s.label} aria-current={active === s.id ? 'location' : undefined} title={s.label} />)}
        </nav>
        <section id="intro" className="ao-slide ao-hero">
          <div className="ao-wrap ao-hero-grid">
            <div className="ao-hero-copy">
              <span className="ao-eyebrow"><span className="ao-kicker-dot" /> Career workspace for India</span>
              <h1>Make your next<br className="ao-desktop-break" /> career move.<br /><span>Smarter.</span></h1>
              <p className="ao-lead">Find the right jobs. Prepare your applications. Track everything in one place.</p>
              <div className="ao-actions">
                <Link to={start} className="ao-button ao-primary">{user ? 'Open dashboard' : 'Get started for free'} <ArrowRight size={19} /></Link>
                <Link to={ROUTES.JOBS} className="ao-button ao-outline">Explore jobs <ArrowUpRight size={17} /></Link>
              </div>
              <div className="ao-trust"><Check size={16} /> Free manual tools <span /> <LockKeyhole size={15} /> Private workspace</div>
            </div>
            <div className="ao-hero-visual"><WorkspacePreview /></div>
          </div>
          <a href="#features" className="ao-next" aria-label="Scroll to how it works"><ArrowDown size={17} /> See how it works</a>
        </section>
        <section id="features" className="ao-slide ao-workflow">
          <div className="ao-wrap">
            <header className="ao-section-heading"><span className="ao-eyebrow">How it works</span><h2>From search to application.<br />One clear workflow.</h2><p>Start free. Unlock automation options when you're ready.</p></header>
            <div className="ao-steps">{steps.map(({icon: Icon,number,label,note}) => <article className="ao-step" key={number}><span className="ao-step-number">{number}</span><span className="ao-step-icon"><Icon size={26} strokeWidth={1.8} /></span><h3>{label}</h3><p>{note}</p></article>)}</div>
            <div className="ao-automation-strip"><div className="ao-auto-icon"><Sparkles size={24} /></div><div><h3>Spend less time on repetitive applications</h3><p>Paid matching and preparation. Authorized attempts when the service is available.</p></div><Link to="/job-application-automation" className="ao-text-link">Explore automation <ArrowRight size={16} /></Link></div>
          </div>
        </section>
        <section id="pricing" className="ao-slide ao-pricing">
          <div className="ao-wrap">
            <header className="ao-section-heading ao-pricing-heading"><div><span className="ao-eyebrow">Flexible plans</span><h2>Start free. Upgrade on your terms.</h2><p>Choose a 24-hour pass or a 30-day plan.</p></div><div className="ao-switch" role="group" aria-label="Billing period"><button type="button" aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>Monthly</button><button type="button" aria-pressed={period === 'day'} onClick={() => setPeriod('day')}>24 hours</button></div></header>
            <div className="ao-plans">
              <article className="ao-plan"><span className="ao-plan-name">Free</span><div className="ao-price">₹0 <small>/ always</small></div><p>Find jobs and manage your search.</p><ul><li><Check size={15} /> Manual applications</li><li><Check size={15} /> Résumé & ATS guidance</li><li><Check size={15} /> Saved jobs & tracking</li></ul><Link className="ao-button ao-outline" to={start}>{user ? 'Open workspace' : 'Start free'}</Link></article>
              {previewTiers.map(tier => <article className={'ao-plan' + (tier.id === 'premium' ? ' ao-plan-highlight' : '')} key={tier.id}><span className="ao-plan-name">{tier.name}</span><div className="ao-price">₹{period === 'month' ? tier.monthlyPrice : tier.dayPrice} <small>{period === 'month' ? '/ 30 days' : '/ 24 hours'}</small></div>{period === 'month' && <p style={{fontSize:'0.8rem',color:'var(--ao-primary, #1d4ed8)',marginTop:'-0.35rem'}}>Approx. ₹{dailyCost(tier.monthlyPrice)}/day</p>}<p>{tier.description}</p><ul><li><Check size={15} /> Everything in Free</li><li><Check size={15} /> Up to {tier.dailyMatches} {period === 'month' ? 'daily matches' : 'matches per pass'}</li><li><Check size={15} /> Up to {period === 'month' ? tier.monthlyApplications : tier.dayAttempts} {period === 'month' ? 'attempts per plan' : 'attempts per pass'}</li></ul><Link className={'ao-button ' + (tier.id === 'premium' ? 'ao-primary' : 'ao-outline')} to={(user ? ROUTES.SUBSCRIPTIONS : ROUTES.SIGNUP) + '?plan=' + tier.id + '&period=' + period}>View plan <ArrowRight size={15} /></Link></article>)}
            </div>
            <p className="ao-plan-note"><ShieldCheck size={16} /> No auto-renewal or placement guarantee. Paid service availability, eligibility and verified checkout apply.</p>
          </div>
        </section>
        <section id="resources" className="ao-slide ao-resources">
          <div className="ao-wrap ao-resources-grid">
            <div><span className="ao-eyebrow">Here for your next step</span><h2 id="about-us">A simpler way to job search.</h2><p>Practical tools for students, freshers and professionals.</p>
              <div className="ao-resource-links">
                <Link to="/job-application-automation"><span><Sparkles size={20} /> Automation guide</span><ArrowUpRight size={18} /></Link><Link to={ROUTES.BLOG}><span><FileText size={20} /> Career guides</span><ArrowUpRight size={18} /></Link><Link to={ROUTES.JOBS}><span><Search size={20} /> Browse opportunities</span><ArrowUpRight size={18} /></Link>
              </div>
              <Link to={start} className="ao-button ao-primary">{user ? 'Open dashboard' : 'Create free account'} <ArrowRight size={19} /></Link>
            </div>
            <div id="faqs" className="ao-faq"><span className="ao-eyebrow">Questions?</span><h3>Good to know.</h3>{questions.map(({q,a}) => <details key={q}><summary>{q}<ChevronDown size={18} /></summary><p>{a}</p></details>)}<p className="ao-support">Need help? <a href="mailto:supportapplyone@gmail.com">Contact support</a></p></div>
          </div>
        </section>
      </div>
    </>
  );
}
