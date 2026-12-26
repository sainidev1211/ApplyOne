import { Link } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { Container } from "@/components/ui/Container";
import { ROUTES } from "@/config/appConfig";
import { previewTiers, dailyCost, commonFeatures } from "@/config/pricing";
export function Pricing() {
  const user = useAuthStore((s) => s.user);
  return (
    <section id="pricing" className="py-20 bg-bg-alt-light dark:bg-bg-alt-dark">
      <Container>
        <div className="max-w-5xl mx-auto space-y-8 text-left">
          <div className="rounded-3xl border border-border-light dark:border-border-dark bg-white dark:bg-card-dark p-8 md:p-10 grid md:grid-cols-2 gap-8 shadow-sm">
            <div className="space-y-4">
              <div className="text-xs font-semibold text-primary uppercase tracking-widest">
                Career workspace
              </div>
              <h2 className="text-3xl md:text-4xl font-extrabold">
                Start free. Review your options.
              </h2>
              <p className="text-text-secondary-light dark:text-text-secondary-dark">
                Search for opportunities, organize applications and prepare your
                next step from a single dashboard. Your core workspace is
                available with no payment required after login. Automation requires a valid paid subscription.
              </p>
              <Link
                to={user ? ROUTES.DASHBOARD : ROUTES.SIGNUP}
                className="inline-flex items-center rounded-xl bg-primary text-white px-5 py-3 font-semibold hover:bg-primary-hover"
              >
                {user ? "Open dashboard" : "Create free account"}
              </Link>
            </div>
            <ul className="space-y-3 text-sm self-center">
              {commonFeatures.map((item) => (
                <li className="flex items-start gap-3" key={item}>
                  <span className="font-bold text-emerald-600">✓</span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <header>
            <p className="text-xs uppercase tracking-wider font-semibold text-primary">
              24-hour passes & monthly automation
            </p>
            <h3 className="text-2xl font-bold">Try for a day. Continue when it works for you.</h3>
            <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-2">
              Manual tools remain free; automated preparation requires an active verified paid subscription. Secure checkout is available only when the payment gateway and automation service are ready. The limits below cap matching and application attempts, subject to consent, authorization and applicable safety limits. They do not guarantee submissions, interviews or offers.
            </p>
          </header>
          <div className="grid md:grid-cols-3 gap-4">
            {previewTiers.map((tier) => (
              <article
                className="bg-white dark:bg-card-dark border border-border-light dark:border-border-dark rounded-2xl p-6 space-y-4 shadow-sm"
                key={tier.id}
              >
                <div>
                  <h4 className="text-xl font-bold">{tier.name}</h4>
                  <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-1">
                    {tier.description}
                  </p>
                </div>
                <div>
                  <span className="text-4xl font-extrabold">
                    ₹{tier.monthlyPrice}
                  </span>
                  <span className="text-sm"> / month</span>
                  <div className="text-sm text-primary font-semibold mt-2">
                    Approx. ₹{dailyCost(tier.monthlyPrice)} / day on the monthly plan
                  </div>
                  <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">
                    One-time payment for 30 days; no automatic renewal.
                  </p>
                </div>
                <ul className="text-sm space-y-2 border-t border-border-light dark:border-border-dark pt-4">
                  {[...commonFeatures, "Paid automation preparation (requires an active verified subscription)", `Up to ${tier.dailyMatches} daily matches`, `Up to ${tier.monthlyApplications} monthly application attempts`].map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="text-emerald-600">✓</span>
                      {item}
                    </li>
                  ))}

                </ul>
                <Link to={user?ROUTES.SUBSCRIPTIONS+"?plan="+tier.id:ROUTES.SIGNUP+"?plan="+tier.id} className="block rounded-xl bg-primary text-white px-4 py-3 text-center text-sm font-bold">Choose {tier.name} →</Link><Link to={(user?ROUTES.SUBSCRIPTIONS:ROUTES.SIGNUP)+"?plan="+tier.id+"&period=day"} className="block rounded-xl border border-primary text-primary px-4 py-3 text-center text-sm font-bold">Try 24 hours for ₹{tier.dayPrice} →</Link><p className="text-xs">Day pass: up to {tier.dailyMatches} matches and {tier.dayAttempts} attempts across 24 hours. No auto-renewal. Check checkout availability before paying.</p>
              </article>
            ))}
          </div>
          <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">
            No placement guarantee. Employer applications depend on authorized
            channels, verified details, eligibility and your approval. No public
            resume sharing is required for the private archive.
          </p>
        </div>
      </Container>
    </section>
  );
}
