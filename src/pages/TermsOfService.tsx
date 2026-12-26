import React, { useEffect } from 'react';
import { Container } from '@/components/ui/Container';
import { Card } from '@/components/ui/Card';
import { SEO } from '@/components/shared/SEO';

export default function TermsOfService() {
  // Scroll to top on mount
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  return (
    <>
      <SEO 
        title="Terms of Service | ApplyOne" 
        description="Read the official terms and conditions governing the use of the ApplyOne job matching and campaign dispatch systems." 
      />
      <div className="py-20 bg-bg-light min-h-screen transition-colors duration-300 relative overflow-hidden text-left">
        {/* Background blobs */}
        <div className="absolute top-0 right-0 w-[500px] h-[500px] rounded-full bg-blue-500/5 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-[500px] h-[500px] rounded-full bg-cyan-500/5 blur-3xl pointer-events-none" />

        <Container className="max-w-4xl relative z-10">
          <div className="space-y-4 mb-10">
            <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-text-primary-light">
              Terms of{' '}
              <span className="bg-gradient-to-r from-blue-600 to-cyan-600 bg-clip-text text-transparent">
                Service
              </span>
            </h1>
            <p className="text-sm text-text-secondary-light">
              Last Updated: July 23, 2026
            </p>
          </div>

          <Card className="p-8 md:p-12 border border-border-light bg-white/90 backdrop-blur-xl shadow-xl space-y-8">
            <section className="space-y-3">
              <h2 className="text-xl font-bold text-text-primary-light">
                1. Agreement to Terms
              </h2>
              <p className="text-sm md:text-base text-text-secondary-light leading-relaxed">
                By accessing or using ApplyOne (the "Service"), you agree to be bound by these Terms of Service. If you do not agree to all of these terms, do not use the Service.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-bold text-text-primary-light">
                2. User Account Registration
              </h2>
              <p className="text-sm md:text-base text-text-secondary-light leading-relaxed">
                To access certain features of the Service, you must register for an account. You agree to provide accurate, current, and complete information during registration and to keep this information updated. You are responsible for safeguarding your account credentials and for any activities or actions under your account.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-bold text-text-primary-light">
                3. Subscriptions, Pricing, and Credits
              </h2>
              <p className="text-sm md:text-base text-text-secondary-light leading-relaxed">
                The candidate workspace, job browsing, résumé and ATS guidance, saved jobs and manual application tracking remain free without checkout. When secure checkout is available, Professional, Premium and Elite automation plans are offered as one-time 24-hour passes (₹12, ₹16 and ₹20 — lasting 24 hours from verified payment, not until midnight) or 30-day plans (₹299, ₹399 and ₹499). A verified captured payment is required for paid access. There is no automatic renewal and day passes never convert automatically to monthly plans. Existing subscription, pass results and payment records remain available after expiry.
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-sm md:text-base text-text-secondary-light">
                <li><strong>Allowances:</strong> Day-pass allowances apply across the entire 24-hour window (up to 10/15/25 matches and 2/3/5 application attempts). Monthly allowances apply per 30-day plan (up to 10/15/25 daily matches and 60/100/150 attempts). Preparation allowances are not guarantees of completed submissions or interviews.</li>
                <li><strong>Cancellations:</strong> You can cancel paid access at any time. Cancellation ends paid automation access; free tools and application history remain available.</li>
                <li><strong>Refunds:</strong> Contact support for a payment issue or refund request. Refunded captures revoke paid access. Applicable statutory rights are unaffected.</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-bold text-text-primary-light">
                4. Acceptable Platform Use
              </h2>
              <p className="text-sm md:text-base text-text-secondary-light leading-relaxed">
                You agree not to use the Service to:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-sm md:text-base text-text-secondary-light">
                <li>Submit false, misleading, or plagiarized resume credentials.</li>
                <li>Attempt to scrape, reverse-engineer, or breach security parameters of the database.</li>
                <li>Spam matching portals or upload malicious scripting files.</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-bold text-text-primary-light">
                5. Limitation of Liability & ATS Shortlisting Disclaimer
              </h2>
              <p className="text-sm md:text-base text-text-secondary-light leading-relaxed font-semibold">
                ApplyOne prepares job matches for review and sends an application only through an authorized employer integration after specific candidate consent. Other forms require personal completion. ATS guidance is an estimate; eligibility and hiring decisions are the employer’s responsibility. ApplyOne does not guarantee interviews, placement guarantees, or employment offers.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-bold text-text-primary-light">
                6. Changes to Terms
              </h2>
              <p className="text-sm md:text-base text-text-secondary-light leading-relaxed">
                We reserve the right, at our sole discretion, to modify or replace these Terms at any time. We will provide at least 30 days' notice before any new terms take effect. By continuing to access or use our Service after those revisions become effective, you agree to be bound by the revised terms.
              </p>
            </section>
          </Card>
        </Container>
      </div>
    </>
  );
}
