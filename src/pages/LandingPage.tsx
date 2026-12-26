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
  LockKeyhole,
  MessageSquare,
  Search,
  ShieldCheck,
  Sparkles,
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
  { id: 'facilities', label: 'Features' },
  { id: 'features', label: 'How it works' },
  { id: 'pricing', label: 'Plans' },
  { id: 'resources', label: 'Explore' },
] as const;

const facilities = [
  { icon: Zap, title: '24-Hour Day Pass', tag: 'From ₹12', tone: 'blue', note: 'Try automation for 24 real hours.' },
  { icon: BriefcaseBusiness, title: 'Real Employer Jobs', tag: 'Free', tone: 'teal', note: 'Fresh official listings with direct links.' },
  { icon: FileCheck2, title: 'ATS Fit Check', tag: 'Free', tone: 'teal', note: 'Transparent keyword match on real JDs.' },
  { icon: ClipboardList, title: 'Manual Apply', tag: 'Free', tone: 'teal', note: 'Apply directly and log every step.' },
  { icon: BookmarkCheck, title: 'Saved Watchlist', tag: 'Free', tone: 'teal', note: 'Notes, follow-ups, and live status.' },
  { icon: Bot, title: 'Automation Agent', tag: 'Paid', tone: 'indigo', note: 'Matches, prepares, blocks duplicates.' },
  { icon: LockKeyhole, title: 'Private Résumé Vault', tag: 'Free', tone: 'slate', note: 'Versioned PDF/DOCX, owner-only access.' },
  { icon: MessageSquare, title: 'Plan-Aware Assistant', tag: 'Free', tone: 'slate', note: 'Live quotas and honest guidance.' },
] as const;

const steps = [
  { icon: FileText, num: '01', title: 'Add résumé & goals', note: 'Save skills, roles, and location once.' },
  { icon: Search, num: '02', title: 'Pick manual or agent', note: 'Apply free or try a ₹12 day pass.' },
  { icon: ShieldCheck, num: '03', title: 'Track real outcomes', note: 'See verified receipts and history clearly.' },
] as const;

const faqs = [
  { q: 'Is ApplyOne free?', a: 'Yes. Job browsing, ATS checks, saved jobs, and manual tracking stay free.' },
  { q: 'How long does a day pass last?', a: 'Exactly 24 hours from verified payment — never cut off at midnight.' },
  { q: 'Do plans auto-renew?', a: 'No. Day passes and 30-day plans are one-time with zero auto-conversion.' },
  { q: 'Are submissions or jobs guaranteed?', a: 'No. Live automation requires verified checkout, consent, and eligible channels.' },
] as const;

function HeroDeck() {
  return (
    <div className="ao-deck" aria-label="ApplyOne workspace overview cards">
      <div className="ao-deck-card ao-deck-main">
        <div className="ao-deck-top">
          <div className="ao-brand-mark"><img src="/logo.png" alt="" /></div>
          <div>
            <strong>ApplyOne Workspace</strong>
            <small>Private candidate hub</small>
          </div>
          <span className="ao-pill-live"><i /> Ready</span>
        </div>

        <div className="ao-deck-tiles">
          <div className="ao-mini-tile">
            <BriefcaseBusiness size={17} />
            <strong>Official roles</strong>
            <small>Direct links</small>
          </div>
          <div className="ao-mini-tile">
            <FileCheck2 size={17} />
            <strong>ATS score</strong>
            <small>JD-matched</small>
          </div>
          <div className="ao-mini-tile">
            <ClipboardList size={17} />
            <strong>Tracker</strong>
            <small>Clear status</small>
          </div>
          <div className="ao-mini-tile ao-mini-accent">
            <Clock size={17} />
            <strong>24h pass</strong>
            <small>From ₹12</small>
          </div>
        </div>

        <div className="ao-deck-foot">
          <ShieldCheck size={15} />
          <span>Consent-first. Zero fake receipts.</span>
        </div>
      </div>

      <div className="ao-float-badge ao-float-top">
        <Zap size={16} />
        <span><strong>₹12 Day Pass</strong> · 24 real hours</span>
      </div>

      <div className="ao-float-badge ao-float-bottom">
        <Check size={16} />
        <span><strong>Free forever</strong> manual tools</span>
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
  const openDayPass = () => {
    setPeriod('day');
    document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <>
      <SEO
        title="Job Application Automation in India for Students and Freshers"
        description="Find relevant Indian jobs and internships, organize manual applications and explore 24-hour day passes or 30-day automation plans with ApplyOne."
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

        {/* SLIDE 1 — HERO */}
        <section id="intro" className="ao-slide ao-hero">
          <div className="ao-wrap ao-hero-grid">
            <div className="ao-hero-copy">
              <span className="ao-eyebrow">
                <i className="ao-dot" /> Career workspace · India
              </span>
              <h1>
                Apply smarter.<br />
                <span>Land faster.</span>
              </h1>
              <p className="ao-lead">
                Real jobs, ATS checks, and optional ₹12 day-pass automation.
              </p>
              <div className="ao-actions">
                <Link to={start} className="ao-btn ao-btn-primary">
                  {user ? 'Open dashboard' : 'Start free'} <ArrowRight size={17} />
                </Link>
                <button type="button" onClick={openDayPass} className="ao-btn ao-btn-ghost">
                  <Zap size={16} /> 24h pass · ₹12
                </button>
              </div>
              <div className="ao-trust-row">
                <span><Check size={14} /> Free manual tools</span>
                <span><LockKeyhole size={14} /> Private workspace</span>
                <span><Clock size={14} /> No auto-renew</span>
              </div>
            </div>

            <div className="ao-hero-visual">
              <HeroDeck />
            </div>
          </div>

          <a href="#facilities" className="ao-scroll-cue" aria-label="Scroll to features">
            <ArrowDown size={15} /> Scroll
          </a>
        </section>

        {/* SLIDE 2 — FACILITIES BENTO GRID */}
        <section id="facilities" className="ao-slide ao-tint">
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

        {/* SLIDE 3 — HOW IT WORKS + DAY-PASS SPOTLIGHT */}
        <section id="features" className="ao-slide">
          <div className="ao-wrap">
            <header className="ao-head">
              <span className="ao-eyebrow">How it works</span>
              <h2>Three steps. Zero clutter.</h2>
            </header>

            <div className="ao-steps">
              {steps.map(({ icon: Icon, num, title, note }) => (
                <article key={num} className="ao-step">
                  <div className="ao-step-top">
                    <span className="ao-step-icon"><Icon size={22} strokeWidth={1.85} /></span>
                    <span className="ao-step-num">{num}</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{note}</p>
                </article>
              ))}
            </div>

            <div className="ao-spotlight">
              <div className="ao-spotlight-copy">
                <span className="ao-spotlight-pill"><Sparkles size={13} /> 24-Hour Day Pass</span>
                <h3>Try automation without a monthly plan.</h3>
                <div className="ao-spotlight-actions">
                  <button type="button" onClick={openDayPass} className="ao-btn ao-btn-light">
                    View day passes <ArrowRight size={16} />
                  </button>
                  <Link to="/job-application-automation" className="ao-spotlight-link">
                    How it works <ArrowUpRight size={15} />
                  </Link>
                </div>
              </div>

              <div className="ao-spotlight-stats">
                <div><strong>₹12</strong><span>24h pass</span></div>
                <div><strong>24h</strong><span>Full window</span></div>
                <div><strong>0</strong><span>Auto-renew</span></div>
              </div>
            </div>
          </div>
        </section>

        {/* SLIDE 4 — PRICING & DAY PASS */}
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
              <ShieldCheck size={14} /> One-time payments · Verified checkout required · History stays free after expiry · No job guarantee
            </p>
          </div>
        </section>

        {/* SLIDE 5 — EXPLORE, FAQ & FINAL CTA */}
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
                <p>Free workspace. Upgrade only if you want.</p>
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
