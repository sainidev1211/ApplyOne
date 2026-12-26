import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookmarkCheck,
  Bot,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  FileCheck2,
  FileText,
  Layers,
  LockKeyhole,
  MessageSquare,
  MousePointerClick,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  X,
  Zap,
} from 'lucide-react';
import { SEO } from '@/components/shared/SEO';
import { StructuredData } from '@/components/shared/StructuredData';
import { ROUTES } from '@/config/appConfig';
import { dailyCost, previewTiers } from '@/config/pricing';
import { useAuthStore } from '@/store/authStore';
import './LandingPage.css';

const slides = [
  { id: 'intro', label: 'Overview' },
  { id: 'why', label: 'Why automate' },
  { id: 'how-we-apply', label: 'How we apply' },
  { id: 'features', label: 'Features' },
  { id: 'feedback', label: 'Highlights' },
  { id: 'pricing', label: 'Plans' },
  { id: 'resources', label: 'Explore' },
] as const;

const manualPain = [
  'Copy-pasting details on every career page',
  'Losing track of which company you applied to',
  'Spending hours filtering outdated job links',
  'Guessing how well your résumé fits a JD',
] as const;

const autoGain = [
  'One profile reused across supported forms',
  'Automatic duplicate-company protection',
  'Fresh official openings matched to you',
  'Clear ATS match & verified status log',
] as const;

const whyCards = [
  { icon: Timer, title: 'Save hours daily', note: 'Skip repetitive form typing and tab switching.' },
  { icon: Target, title: 'Relevant roles only', note: 'Matched to your skills, type, and location.' },
  { icon: Layers, title: 'Zero duplicates', note: 'Never apply twice to the same company.' },
  { icon: ShieldCheck, title: 'Stay in control', note: 'Explicit consent before any authorized send.' },
] as const;

const applyPipeline = [
  { icon: Search, step: '01', title: 'Find matching roles', note: 'Scans fresh official employer boards for your target roles and location.' },
  { icon: FileCheck2, step: '02', title: 'Align résumé to JD', note: 'Checks your real résumé against the JD and prepares a tailored summary & cover letter.' },
  { icon: MousePointerClick, step: '03', title: 'Fill career details', note: 'Prepares your basic profile fields on supported official forms for review or assist.' },
  { icon: Layers, step: '04', title: 'Block duplicates', note: 'Checks company history so you never submit twice to the same employer.' },
  { icon: ClipboardList, step: '05', title: 'Track real status', note: 'Separates prepared drafts, attempts, uncertain sends, and verified receipts.' },
  { icon: ShieldCheck, step: '06', title: 'You approve & pause', note: 'Custom questions, assessments, and pause/resume stay under your control.' },
] as const;

const facilities = [
  { icon: BriefcaseBusiness, title: 'Real Employer Jobs', tag: 'Verified feed', tone: 'teal', note: 'Fresh Greenhouse & Lever openings.' },
  { icon: FileCheck2, title: 'ATS Fit Check', tag: 'JD-based', tone: 'teal', note: 'Transparent keyword match & tips.' },
  { icon: ClipboardList, title: 'Manual Apply', tag: 'Always open', tone: 'teal', note: 'Direct apply links & status logger.' },
  { icon: BookmarkCheck, title: 'Saved Watchlist', tag: 'Private', tone: 'slate', note: 'Notes, follow-ups, live open status.' },
  { icon: Bot, title: 'Automation Agent', tag: 'Background', tone: 'indigo', note: 'Matches, prepares, logs every step.' },
  { icon: MousePointerClick, title: 'Form Assistant', tag: 'Guided', tone: 'blue', note: 'Reviewed basic-field fill helper.' },
  { icon: LockKeyhole, title: 'Résumé Vault', tag: 'Private', tone: 'slate', note: 'Versioned PDF/DOCX, owner-only.' },
  { icon: MessageSquare, title: 'Smart Assistant', tag: 'Grounded', tone: 'blue', note: 'Honest guidance & live status help.' },
] as const;

/* Clearly labelled illustrative workflow highlights (not fabricated verified customer reviews). */
const feedbackItems = [
  { role: 'Final-year student · Bengaluru', tag: 'Workflow preview', quote: 'Having official job links, ATS checks, and my application log in one place beats messy spreadsheets.' },
  { role: 'Fresher applicant · Pune', tag: 'Workflow preview', quote: 'Blocking duplicate company applications saves me from accidentally applying to the same employer twice.' },
  { role: 'Internship seeker · Delhi NCR', tag: 'Workflow preview', quote: 'I love that the summary and cover letter stick to my real résumé instead of inventing fake skills.' },
  { role: 'Software developer · Hyderabad', tag: 'Workflow preview', quote: 'Separating prepared drafts from verified employer receipts makes my job search actually honest.' },
  { role: 'Data analyst · Mumbai', tag: 'Workflow preview', quote: 'Saved jobs with follow-up dates help me stay consistent without losing track of open roles.' },
  { role: 'Backend candidate · Noida', tag: 'Workflow preview', quote: 'Custom questions and assessments wait for my review, so I stay completely in control.' },
] as const;

const faqs = [
  { q: 'Is ApplyOne free to start?', a: 'Yes. Job browsing, ATS checks, saved jobs, and manual tracking stay free.' },
  { q: 'Does ApplyOne fabricate résumé skills?', a: 'No. Every summary and cover letter is grounded strictly in your saved résumé and profile.' },
  { q: 'How long does a day pass last?', a: 'Exactly 24 real hours from verified payment — never cut off at midnight.' },
  { q: 'Do plans auto-renew?', a: 'No. Day passes and 30-day plans are one-time with zero auto-conversion.' },
] as const;

function HeroDeck() {
  return (
    <div className="ao-deck" aria-label="ApplyOne workspace overview cards">
      <div className="ao-deck-card ao-deck-main">
        <div className="ao-deck-top">
          <div className="ao-brand-mark"><img src="/logo.png" alt="" /></div>
          <div>
            <strong>ApplyOne Workspace</strong>
            <small>Candidate career hub</small>
          </div>
          <span className="ao-pill-live"><i /> Active</span>
        </div>

        <div className="ao-deck-tiles">
          <div className="ao-mini-tile">
            <Search size={17} />
            <strong>Role matching</strong>
            <small>Fresh boards</small>
          </div>
          <div className="ao-mini-tile">
            <FileCheck2 size={17} />
            <strong>JD alignment</strong>
            <small>Tailored drafts</small>
          </div>
          <div className="ao-mini-tile">
            <MousePointerClick size={17} />
            <strong>Career forms</strong>
            <small>Guided details</small>
          </div>
          <div className="ao-mini-tile ao-mini-accent">
            <ShieldCheck size={17} />
            <strong>Verified log</strong>
            <small>Zero fake data</small>
          </div>
        </div>

        <div className="ao-deck-foot">
          <LockKeyhole size={15} />
          <span>Private workspace. You stay in control.</span>
        </div>
      </div>

      <div className="ao-float-badge ao-float-top">
        <Sparkles size={15} />
        <span><strong>Smart JD match</strong> · Tailored prep</span>
      </div>

      <div className="ao-float-badge ao-float-bottom">
        <Check size={15} />
        <span><strong>Duplicate guard</strong> · Same-company block</span>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const user = useAuthStore((s) => s.user);
  const [period, setPeriod] = useState<'day' | 'month'>('day');
  const [active, setActive] = useState<string>('intro');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      },
      { rootMargin: '-30% 0px -45% 0px' },
    );
    slides.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  const start = user ? ROUTES.DASHBOARD : ROUTES.SIGNUP;
  const jumpTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

  return (
    <>
      <SEO
        title="Job Application Automation in India for Students and Freshers"
        description="Discover real Indian jobs and internships, align your résumé to job descriptions, organize manual applications and explore optional automation plans with ApplyOne."
        canonical="https://www.applyone.co.in/"
      />
      <StructuredData />

      <div className="applyone-landing">
        <nav className="ao-slide-nav" aria-label="Homepage slides">
          {slides.map((s) => (
            <a
              key={s.id}
              href={'#' + s.id}
              aria-label={s.label}
              aria-current={active === s.id ? 'location' : undefined}
              data-label={s.label}
            />
          ))}
        </nav>

        {/* SLIDE 1 — HERO (ZERO PRICES) */}
        <section id="intro" className="ao-slide ao-hero">
          <div className="ao-wrap ao-hero-grid">
            <div className="ao-hero-copy ao-rise">
              <span className="ao-eyebrow">
                <i className="ao-dot" /> Career workspace · India
              </span>
              <h1>
                Apply smarter.<br />
                <span>Land faster.</span>
              </h1>
              <p className="ao-lead">
                Find real roles, align your résumé to each JD, and automate repetitive applications.
              </p>
              <div className="ao-actions">
                <Link to={start} className="ao-btn ao-btn-primary">
                  {user ? 'Open dashboard' : 'Get started'} <ArrowRight size={17} />
                </Link>
                <button type="button" onClick={() => jumpTo('how-we-apply')} className="ao-btn ao-btn-ghost">
                  How we apply <ArrowDown size={15} />
                </button>
              </div>
              <div className="ao-trust-row">
                <span><ShieldCheck size={14} /> Consent-first</span>
                <span><LockKeyhole size={14} /> Private workspace</span>
                <span><Zap size={14} /> Official job feeds</span>
              </div>
            </div>

            <div className="ao-hero-visual ao-rise ao-delay">
              <HeroDeck />
            </div>
          </div>

          <a href="#why" className="ao-scroll-cue" aria-label="Scroll to why automation">
            <ArrowDown size={15} /> Scroll
          </a>
        </section>

        {/* SLIDE 2 — WHY AUTOMATION (ZERO PRICES) */}
        <section id="why" className="ao-slide ao-tint">
          <div className="ao-wrap">
            <header className="ao-head">
              <span className="ao-eyebrow">Why automation</span>
              <h2>Stop losing hours to repetitive forms.</h2>
            </header>

            <div className="ao-compare">
              <article className="ao-compare-card ao-compare-old">
                <span className="ao-compare-label">Manual job hunt</span>
                <ul>
                  {manualPain.map((item) => (
                    <li key={item}><X size={15} /> <span>{item}</span></li>
                  ))}
                </ul>
              </article>

              <article className="ao-compare-card ao-compare-new">
                <span className="ao-compare-label">With ApplyOne</span>
                <ul>
                  {autoGain.map((item) => (
                    <li key={item}><Check size={15} /> <span>{item}</span></li>
                  ))}
                </ul>
              </article>
            </div>

            <div className="ao-why-grid">
              {whyCards.map(({ icon: Icon, title, note }) => (
                <article key={title} className="ao-why-tile">
                  <span className="ao-why-icon"><Icon size={19} strokeWidth={1.9} /></span>
                  <h3>{title}</h3>
                  <p>{note}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* SLIDE 3 — HOW WE APPLY FOR YOU (ZERO PRICES) */}
        <section id="how-we-apply" className="ao-slide">
          <div className="ao-wrap">
            <header className="ao-head ao-head-row">
              <div>
                <span className="ao-eyebrow">How we apply for you</span>
                <h2>From role match to career page.</h2>
              </div>
              <Link to="/job-application-automation" className="ao-btn ao-btn-ghost">
                Explore workflow <ArrowUpRight size={15} />
              </Link>
            </header>

            <div className="ao-pipeline">
              {applyPipeline.map(({ icon: Icon, step, title, note }) => (
                <article key={step} className="ao-pipe-card">
                  <div className="ao-pipe-top">
                    <span className="ao-pipe-icon"><Icon size={20} strokeWidth={1.9} /></span>
                    <span className="ao-pipe-num">{step}</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{note}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* SLIDE 4 — EVERYTHING INSIDE APPLYONE (FACILITIES BENTO) */}
        <section id="features" className="ao-slide ao-tint">
          <div className="ao-wrap">
            <header className="ao-head">
              <span className="ao-eyebrow">Features</span>
              <h2>Every tool, one workspace.</h2>
            </header>

            <div className="ao-bento">
              {facilities.map(({ icon: Icon, title, tag, tone, note }) => (
                <article key={title} className={'ao-tile ao-tone-' + tone}>
                  <div className="ao-tile-head">
                    <span className="ao-tile-icon"><Icon size={20} strokeWidth={1.9} /></span>
                    <span className="ao-tile-tag">{tag}</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{note}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* SLIDE 5 — AUTO-SCROLLING FEEDBACK / WORKFLOW HIGHLIGHTS (RIGHT TO LEFT) */}
        <section id="feedback" className="ao-slide ao-marquee-slide">
          <div className="ao-wrap">
            <header className="ao-head ao-head-center">
              <span className="ao-eyebrow">Early-access highlights</span>
              <h2>Designed around real job searches.</h2>
              <p className="ao-sub">Illustrative workflow feedback — hover to pause.</p>
            </header>
          </div>

          <div className="ao-marquee" aria-label="Illustrative workflow feedback carousel">
            <div className="ao-marquee-track">
              {[...feedbackItems, ...feedbackItems].map((item, idx) => (
                <article key={idx} className="ao-quote-card" aria-hidden={idx >= feedbackItems.length}>
                  <span className="ao-quote-tag">{item.tag}</span>
                  <p>“{item.quote}”</p>
                  <div className="ao-quote-foot">
                    <span className="ao-avatar">{item.role[0]}</span>
                    <strong>{item.role}</strong>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <div className="ao-wrap ao-marquee-stats">
            <div><ShieldCheck size={16} /> <strong>Honest tracking</strong><span>Verified vs self-reported</span></div>
            <div><Layers size={16} /> <strong>Duplicate guard</strong><span>Same-company protection</span></div>
            <div><LockKeyhole size={16} /> <strong>Private by default</strong><span>Owner-scoped résumés</span></div>
          </div>
        </section>

        {/* SLIDE 6 — PLANS & 24-HOUR DAY PASS */}
        <section id="pricing" className="ao-slide ao-tint">
          <div className="ao-wrap">
            <header className="ao-head ao-head-row">
              <div>
                <span className="ao-eyebrow">Flexible plans</span>
                <h2>Start free. Upgrade on your terms.</h2>
              </div>
              <div className="ao-toggle" role="group" aria-label="Billing period">
                <button type="button" aria-pressed={period === 'day'} onClick={() => setPeriod('day')}>
                  24 hours
                </button>
                <button type="button" aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>
                  30 days
                </button>
              </div>
            </header>

            <div className="ao-plans">
              <article className="ao-plan">
                <span className="ao-plan-name">Free</span>
                <div className="ao-price">₹0 <small>/ always</small></div>
                <span className="ao-subprice">No card required</span>
                <ul>
                  <li><Check size={14} /> Official job directory</li>
                  <li><Check size={14} /> ATS check & résumé vault</li>
                  <li><Check size={14} /> Manual apply & saved jobs</li>
                </ul>
                <Link className="ao-btn ao-btn-ghost ao-btn-full" to={start}>
                  {user ? 'Open workspace' : 'Start free'}
                </Link>
              </article>

              {previewTiers.map((tier) => {
                const featured = tier.id === 'premium';
                const price = period === 'day' ? tier.dayPrice : tier.monthlyPrice;
                const attempts = period === 'day' ? tier.dayAttempts : tier.monthlyApplications;
                return (
                  <article key={tier.id} className={'ao-plan' + (featured ? ' ao-plan-featured' : '')}>
                    <div className="ao-plan-top">
                      <span className="ao-plan-name">{tier.name}</span>
                      {featured && <span className="ao-pop">Popular</span>}
                    </div>
                    <div className="ao-price">
                      ₹{price} <small>{period === 'day' ? '/ 24 hours' : '/ 30 days'}</small>
                    </div>
                    <span className="ao-subprice">
                      {period === 'day' ? 'One-time · Full 24h' : `Approx. ₹${dailyCost(tier.monthlyPrice)}/day`}
                    </span>
                    <ul>
                      <li><Check size={14} /> Everything in Free</li>
                      <li><Check size={14} /> Up to {tier.dailyMatches} {period === 'day' ? 'matches / pass' : 'matches / day'}</li>
                      <li><Check size={14} /> Up to {attempts} {period === 'day' ? 'attempts / pass' : 'attempts / plan'}</li>
                    </ul>
                    <Link
                      className={'ao-btn ao-btn-full ' + (featured ? 'ao-btn-primary' : 'ao-btn-ghost')}
                      to={(user ? ROUTES.SUBSCRIPTIONS : ROUTES.SIGNUP) + '?plan=' + tier.id + '&period=' + period}
                    >
                      View plan <ArrowRight size={14} />
                    </Link>
                  </article>
                );
              })}
            </div>

            <p className="ao-footnote">
              <Clock size={14} /> One-time payments · Verified checkout required · History stays free after expiry · No job guarantee
            </p>
          </div>
        </section>

        {/* SLIDE 7 — EXPLORE, FAQ & FINAL CTA */}
        <section id="resources" className="ao-slide">
          <div className="ao-wrap ao-end-stack">
            <div className="ao-end-grid">
              <div>
                <span className="ao-eyebrow">Resources</span>
                <h2 id="about-us" className="ao-h2-sm">Built for real job searches.</h2>
                <div className="ao-link-cards">
                  <Link to="/job-application-automation" className="ao-link-card">
                    <span className="ao-lc-icon"><Sparkles size={18} /></span>
                    <div><strong>Automation guide</strong><small>How matching & consent work</small></div>
                    <ArrowUpRight size={17} />
                  </Link>
                  <Link to={ROUTES.BLOG} className="ao-link-card">
                    <span className="ao-lc-icon"><FileText size={18} /></span>
                    <div><strong>Career guides</strong><small>Résumés, interviews, internships</small></div>
                    <ArrowUpRight size={17} />
                  </Link>
                  <Link to={ROUTES.JOBS} className="ao-link-card">
                    <span className="ao-lc-icon"><Search size={18} /></span>
                    <div><strong>Jobs directory</strong><small>Browse live employer roles</small></div>
                    <ArrowUpRight size={17} />
                  </Link>
                </div>
              </div>

              <div id="faqs" className="ao-faq-card">
                <span className="ao-eyebrow">FAQ</span>
                <h3>Quick answers</h3>
                {faqs.map(({ q, a }) => (
                  <details key={q}>
                    <summary>{q}<ChevronDown size={16} /></summary>
                    <p>{a}</p>
                  </details>
                ))}
                <p className="ao-support">
                  Questions? <a href="mailto:supportapplyone@gmail.com">supportapplyone@gmail.com</a>
                </p>
              </div>
            </div>

            <div className="ao-cta-banner">
              <div>
                <h3>Ready to organize your search?</h3>
                <p>Free workspace. Upgrade only when you want.</p>
              </div>
              <div className="ao-cta-actions">
                <Link to={start} className="ao-btn ao-btn-primary">
                  {user ? 'Open dashboard' : 'Create free account'} <ArrowRight size={16} />
                </Link>
                <Link to={ROUTES.JOBS} className="ao-btn ao-btn-ghost">
                  Browse jobs
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
