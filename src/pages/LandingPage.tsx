import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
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

const ease = [0.22, 1, 0.36, 1] as const;

const reveal = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.14 },
  transition: { duration: 0.45, ease },
};

const manualPain = [
  'Copy-pasting profile details on every career page',
  'Losing track of which companies you already applied to',
  'Filtering through expired or duplicate job links',
  'Guessing how closely your résumé matches a role',
] as const;

const autoGain = [
  'One saved profile reused across supported forms',
  'Automatic same-company duplicate protection',
  'Fresh official openings matched to your preferences',
  'Evidence-based ATS match and verified status log',
] as const;

const whyCards = [
  { icon: Timer, title: 'Save hours daily', note: 'Eliminate repetitive form typing and tab switching.' },
  { icon: Target, title: 'Relevant roles only', note: 'Filtered by skills, employment type, and location.' },
  { icon: Layers, title: 'Zero duplicates', note: 'Prevents repeat submissions to the same employer.' },
  { icon: ShieldCheck, title: 'Full user control', note: 'Explicit consent before any authorized submission.' },
] as const;

const applyPipeline = [
  { icon: Search, step: '01', title: 'Find matching roles', note: 'Scans fresh official employer boards for your target roles and location.' },
  { icon: FileCheck2, step: '02', title: 'Align résumé to JD', note: 'Checks your real résumé against the JD and prepares a tailored summary & cover letter.' },
  { icon: MousePointerClick, step: '03', title: 'Fill career details', note: 'Prepares basic profile fields on supported official forms for review or assist.' },
  { icon: Layers, step: '04', title: 'Block duplicates', note: 'Checks company history so you never apply twice to the same employer.' },
  { icon: ClipboardList, step: '05', title: 'Track real status', note: 'Separates prepared drafts, attempts, uncertain sends, and verified receipts.' },
  { icon: ShieldCheck, step: '06', title: 'You approve & pause', note: 'Custom questions, assessments, and pause/resume stay under your control.' },
] as const;

const facilities = [
  { icon: BriefcaseBusiness, title: 'Real employer jobs', tag: 'Verified feed', note: 'Fresh Greenhouse & Lever openings.' },
  { icon: FileCheck2, title: 'ATS alignment', tag: 'JD-based', note: 'Transparent keyword match & guidance.' },
  { icon: ClipboardList, title: 'Manual apply', tag: 'Always open', note: 'Direct apply links & status tracker.' },
  { icon: BookmarkCheck, title: 'Saved watchlist', tag: 'Private', note: 'Notes, follow-ups, and live status.' },
  { icon: Bot, title: 'Automation agent', tag: 'Background', note: 'Matches, prepares, and logs every step.' },
  { icon: MousePointerClick, title: 'Form assistant', tag: 'Guided', note: 'Reviewed basic-field fill helper.' },
  { icon: LockKeyhole, title: 'Résumé vault', tag: 'Private', note: 'Versioned PDF/DOCX, owner-scoped.' },
  { icon: MessageSquare, title: 'Smart assistant', tag: 'Grounded', note: 'Honest guidance & live status help.' },
] as const;

/* Clearly labelled illustrative workflow highlights (not fabricated verified customer reviews). */
const feedbackItems = [
  { role: 'Final-year student · Bengaluru', tag: 'Workflow preview', quote: 'Having official job links, ATS checks, and my application log in one place replaces messy spreadsheets.' },
  { role: 'Fresher applicant · Pune', tag: 'Workflow preview', quote: 'Blocking duplicate company applications keeps me from accidentally applying to the same employer twice.' },
  { role: 'Internship seeker · Delhi NCR', tag: 'Workflow preview', quote: 'The summary and cover letter stick to my real résumé instead of inventing skills I do not have.' },
  { role: 'Software developer · Hyderabad', tag: 'Workflow preview', quote: 'Separating prepared drafts from verified employer receipts keeps my job search honest.' },
  { role: 'Data analyst · Mumbai', tag: 'Workflow preview', quote: 'Saved jobs with follow-up dates help me stay consistent without losing track of open roles.' },
  { role: 'Backend candidate · Noida', tag: 'Workflow preview', quote: 'Custom questions and assessments wait for my review, so I stay completely in control.' },
] as const;

const faqs = [
  { q: 'Is ApplyOne free to start?', a: 'Yes. Job browsing, ATS checks, saved jobs, and manual tracking stay free.' },
  { q: 'Does ApplyOne fabricate résumé skills?', a: 'No. Every summary and cover letter is grounded strictly in your saved résumé and profile.' },
  { q: 'How long does a day pass last?', a: 'Exactly 24 real hours from verified payment — never cut off at midnight.' },
  { q: 'Do plans auto-renew?', a: 'No. Day passes and 30-day plans are one-time with zero auto-conversion.' },
] as const;

function HeroWorkspace() {
  const rows = [
    { icon: Search, label: 'Role discovery', detail: 'Fresh official boards', status: 'Synced' },
    { icon: FileCheck2, label: 'JD alignment', detail: 'Résumé keyword check', status: 'Matched' },
    { icon: MousePointerClick, label: 'Career-page prep', detail: 'Basic profile fields', status: 'Ready' },
    { icon: ShieldCheck, label: 'Application log', detail: 'Receipt verification', status: 'Tracked' },
  ] as const;

  return (
    <motion.div
      className="ao-frame"
      aria-label="ApplyOne workspace preview"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.08, ease }}
    >
      <div className="ao-frame-bar">
        <div className="ao-frame-brand">
          <img src="/logo.png" alt="" />
          <span>ApplyOne Workspace</span>
        </div>
        <span className="ao-status-dot">Active</span>
      </div>

      <div className="ao-frame-body">
        <div className="ao-frame-head">
          <span>Workflow stage</span>
          <span>Status</span>
        </div>
        {rows.map(({ icon: Icon, label, detail, status }, i) => (
          <motion.div
            className="ao-frame-row"
            key={label}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35, delay: 0.16 + i * 0.06, ease }}
          >
            <span className="ao-frame-ico"><Icon size={17} strokeWidth={1.9} /></span>
            <div className="ao-frame-text">
              <strong>{label}</strong>
              <small>{detail}</small>
            </div>
            <span className="ao-badge">{status}</span>
          </motion.div>
        ))}
      </div>

      <div className="ao-frame-foot">
        <LockKeyhole size={14} />
        <span>Private workspace · Duplicate company guard enabled</span>
      </div>
    </motion.div>
  );
}

export default function LandingPage() {
  const user = useAuthStore((s) => s.user);
  const [period, setPeriod] = useState<'day' | 'month'>('day');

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
        {/* SECTION 1 — HERO (FITS IN FIRST SCREEN, ZERO PRICES) */}
        <section id="intro" className="ao-section ao-hero">
          <div className="ao-wrap ao-hero-stack">
            <div className="ao-hero-grid">
              <motion.div
                className="ao-hero-copy"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease }}
              >
                <span className="ao-eyebrow">Career workspace for India</span>
                <h1>
                  Apply smarter.<br />
                  <span>Manage every role in one place.</span>
                </h1>
                <p className="ao-lead">
                  Find verified openings, align your résumé to each job description, and automate repetitive career-page applications with full control.
                </p>
                <div className="ao-actions">
                  <Link to={start} className="ao-btn ao-btn-primary">
                    {user ? 'Open dashboard' : 'Get started'} <ArrowRight size={16} />
                  </Link>
                  <button type="button" onClick={() => jumpTo('how-we-apply')} className="ao-btn ao-btn-ghost">
                    How we apply
                  </button>
                </div>
                <div className="ao-meta-row">
                  <span><ShieldCheck size={15} /> Consent-first</span>
                  <span><LockKeyhole size={15} /> Private résumés</span>
                  <span><Zap size={15} /> Official employer feeds</span>
                </div>
              </motion.div>

              <div className="ao-hero-visual">
                <HeroWorkspace />
              </div>
            </div>

            <motion.div
              className="ao-hero-strip"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.25, ease }}
            >
              <div><Search size={16} /><span>Official Greenhouse & Lever feeds</span></div>
              <div><FileCheck2 size={16} /><span>Evidence-based JD alignment</span></div>
              <div><Layers size={16} /><span>Same-company duplicate guard</span></div>
              <div><ShieldCheck size={16} /><span>Verified vs self-reported logs</span></div>
            </motion.div>
          </div>
        </section>

        {/* SECTION 2 — WHY AUTOMATION (ZERO PRICES) */}
        <section id="why" className="ao-section ao-tint">
          <div className="ao-wrap">
            <motion.header className="ao-head" {...reveal}>
              <span className="ao-eyebrow">Why automation</span>
              <h2>Built to replace repetitive application work.</h2>
              <p>Keep your time for interview preparation instead of copying the same fields into dozens of forms.</p>
            </motion.header>

            <motion.div className="ao-compare" {...reveal}>
              <div className="ao-compare-col">
                <div className="ao-compare-head ao-head-muted">Manual job hunt</div>
                <ul>
                  {manualPain.map((item) => (
                    <li key={item}><X size={16} /> <span>{item}</span></li>
                  ))}
                </ul>
              </div>
              <div className="ao-compare-col ao-compare-col-dark">
                <div className="ao-compare-head ao-head-accent">With ApplyOne</div>
                <ul>
                  {autoGain.map((item) => (
                    <li key={item}><Check size={16} /> <span>{item}</span></li>
                  ))}
                </ul>
              </div>
            </motion.div>

            <div className="ao-grid-4 ao-hairline-grid">
              {whyCards.map(({ icon: Icon, title, note }, i) => (
                <motion.article
                  key={title}
                  className="ao-cell"
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.35, delay: i * 0.05, ease }}
                >
                  <span className="ao-cell-ico"><Icon size={19} strokeWidth={1.85} /></span>
                  <h3>{title}</h3>
                  <p>{note}</p>
                </motion.article>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 3 — HOW WE APPLY FOR YOU (ZERO PRICES) */}
        <section id="how-we-apply" className="ao-section">
          <div className="ao-wrap">
            <motion.header className="ao-head ao-head-row" {...reveal}>
              <div>
                <span className="ao-eyebrow">How we apply for you</span>
                <h2>From role matching to career-page submission.</h2>
              </div>
              <Link to="/job-application-automation" className="ao-btn ao-btn-ghost">
                Explore workflow <ArrowUpRight size={15} />
              </Link>
            </motion.header>

            <div className="ao-grid-3">
              {applyPipeline.map(({ icon: Icon, step, title, note }, i) => (
                <motion.article
                  key={step}
                  className="ao-card"
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.38, delay: (i % 3) * 0.06, ease }}
                >
                  <div className="ao-card-top">
                    <span className="ao-card-ico"><Icon size={19} strokeWidth={1.85} /></span>
                    <span className="ao-step-num">{step}</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{note}</p>
                </motion.article>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 4 — PLATFORM FEATURES */}
        <section id="features" className="ao-section ao-tint">
          <div className="ao-wrap">
            <motion.header className="ao-head" {...reveal}>
              <span className="ao-eyebrow">Platform</span>
              <h2>Everything needed for a structured job search.</h2>
            </motion.header>

            <div className="ao-grid-4">
              {facilities.map(({ icon: Icon, title, tag, note }, i) => (
                <motion.article
                  key={title}
                  className="ao-card ao-card-compact"
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.35, delay: (i % 4) * 0.05, ease }}
                >
                  <div className="ao-card-top">
                    <span className="ao-card-ico"><Icon size={19} strokeWidth={1.85} /></span>
                    <span className="ao-tag">{tag}</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{note}</p>
                </motion.article>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 5 — SLOW RIGHT-TO-LEFT MARQUEE */}
        <section id="feedback" className="ao-section ao-marquee-section">
          <div className="ao-wrap">
            <motion.header className="ao-head" {...reveal}>
              <span className="ao-eyebrow">Early-access highlights</span>
              <h2>Designed around real candidate workflows.</h2>
              <p>Illustrative workflow notes — hover any card to pause.</p>
            </motion.header>
          </div>

          <div className="ao-marquee" aria-label="Illustrative workflow feedback carousel">
            <div className="ao-marquee-track">
              {[...feedbackItems, ...feedbackItems].map((item, idx) => (
                <article key={idx} className="ao-quote" aria-hidden={idx >= feedbackItems.length}>
                  <span className="ao-tag">{item.tag}</span>
                  <p>“{item.quote}”</p>
                  <div className="ao-quote-by">
                    <span className="ao-avatar">{item.role[0]}</span>
                    <span>{item.role}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <motion.div className="ao-wrap ao-pillars" {...reveal}>
            <div><ShieldCheck size={17} /> <strong>Honest tracking</strong><span>Verified vs self-reported</span></div>
            <div><Layers size={17} /> <strong>Duplicate guard</strong><span>Same-company protection</span></div>
            <div><LockKeyhole size={17} /> <strong>Private by default</strong><span>Owner-scoped résumés</span></div>
          </motion.div>
        </section>

        {/* SECTION 6 — PRICING & DAY PASS */}
        <section id="pricing" className="ao-section ao-tint">
          <div className="ao-wrap">
            <motion.header className="ao-head ao-head-row" {...reveal}>
              <div>
                <span className="ao-eyebrow">Pricing</span>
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
            </motion.header>

            <div className="ao-plans">
              <motion.article className="ao-plan" {...reveal}>
                <div className="ao-plan-head">
                  <span className="ao-plan-name">Free</span>
                </div>
                <div className="ao-price">₹0 <small>/ always</small></div>
                <span className="ao-subprice">No card required</span>
                <ul>
                  <li><Check size={15} /> Official job directory</li>
                  <li><Check size={15} /> ATS check & résumé vault</li>
                  <li><Check size={15} /> Manual apply & saved jobs</li>
                </ul>
                <Link className="ao-btn ao-btn-ghost ao-btn-full" to={start}>
                  {user ? 'Open workspace' : 'Start free'}
                </Link>
              </motion.article>

              {previewTiers.map((tier, i) => {
                const featured = tier.id === 'premium';
                const price = period === 'day' ? tier.dayPrice : tier.monthlyPrice;
                const attempts = period === 'day' ? tier.dayAttempts : tier.monthlyApplications;
                return (
                  <motion.article
                    key={tier.id}
                    className={'ao-plan' + (featured ? ' ao-plan-featured' : '')}
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{ duration: 0.36, delay: (i + 1) * 0.05, ease }}
                  >
                    <div className="ao-plan-head">
                      <span className="ao-plan-name">{tier.name}</span>
                      {featured && <span className="ao-pop">Recommended</span>}
                    </div>
                    <motion.div
                      key={`${tier.id}-${period}`}
                      className="ao-price"
                      initial={{ opacity: 0.4, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      ₹{price} <small>{period === 'day' ? '/ 24 hours' : '/ 30 days'}</small>
                    </motion.div>
                    <span className="ao-subprice">
                      {period === 'day' ? 'One-time · Full 24h' : `Approx. ₹${dailyCost(tier.monthlyPrice)}/day`}
                    </span>
                    <ul>
                      <li><Check size={15} /> Everything in Free</li>
                      <li><Check size={15} /> Up to {tier.dailyMatches} {period === 'day' ? 'matches / pass' : 'matches / day'}</li>
                      <li><Check size={15} /> Up to {attempts} {period === 'day' ? 'attempts / pass' : 'attempts / plan'}</li>
                    </ul>
                    <Link
                      className={'ao-btn ao-btn-full ' + (featured ? 'ao-btn-primary' : 'ao-btn-ghost')}
                      to={(user ? ROUTES.SUBSCRIPTIONS : ROUTES.SIGNUP) + '?plan=' + tier.id + '&period=' + period}
                    >
                      View plan <ArrowRight size={15} />
                    </Link>
                  </motion.article>
                );
              })}
            </div>

            <p className="ao-footnote">
              <Clock size={14} /> One-time payments · Verified checkout required · History stays free after expiry · No job guarantee
            </p>
          </div>
        </section>

        {/* SECTION 7 — RESOURCES, FAQ & CTA */}
        <section id="resources" className="ao-section">
          <div className="ao-wrap ao-end-stack">
            <motion.div className="ao-end-grid" {...reveal}>
              <div>
                <span className="ao-eyebrow">Resources</span>
                <h2 id="about-us" className="ao-h2-sm">Built for real job searches.</h2>
                <div className="ao-link-list">
                  <Link to="/job-application-automation" className="ao-link-row">
                    <span className="ao-card-ico"><Sparkles size={18} /></span>
                    <div><strong>Automation guide</strong><small>How matching & consent work</small></div>
                    <ArrowUpRight size={17} />
                  </Link>
                  <Link to={ROUTES.BLOG} className="ao-link-row">
                    <span className="ao-card-ico"><FileText size={18} /></span>
                    <div><strong>Career guides</strong><small>Résumés, interviews, internships</small></div>
                    <ArrowUpRight size={17} />
                  </Link>
                  <Link to={ROUTES.JOBS} className="ao-link-row">
                    <span className="ao-card-ico"><Search size={18} /></span>
                    <div><strong>Jobs directory</strong><small>Browse live employer roles</small></div>
                    <ArrowUpRight size={17} />
                  </Link>
                </div>
              </div>

              <div id="faqs" className="ao-faq">
                <span className="ao-eyebrow">FAQ</span>
                <h3>Common questions</h3>
                {faqs.map(({ q, a }) => (
                  <details key={q}>
                    <summary>{q}<ChevronDown size={16} /></summary>
                    <p>{a}</p>
                  </details>
                ))}
                <p className="ao-support">
                  Support: <a href="mailto:supportapplyone@gmail.com">supportapplyone@gmail.com</a>
                </p>
              </div>
            </motion.div>

            <motion.div className="ao-cta" {...reveal}>
              <div>
                <h3>Ready to organize your job search?</h3>
                <p>Start with a free workspace. Upgrade only when you need automation.</p>
              </div>
              <div className="ao-cta-actions">
                <Link to={start} className="ao-btn ao-btn-primary">
                  {user ? 'Open dashboard' : 'Create free account'} <ArrowRight size={16} />
                </Link>
                <Link to={ROUTES.JOBS} className="ao-btn ao-btn-ghost">
                  Browse jobs
                </Link>
              </div>
            </motion.div>
          </div>
        </section>
      </div>
    </>
  );
}
