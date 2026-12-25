import React from 'react';
import { Hero } from '@/features/marketing/components/Hero';
import { Features } from '@/features/marketing/components/Features';
import { Pricing } from '@/features/marketing/components/Pricing';
import { Resources } from '@/features/marketing/components/Resources';
import { Reviews } from '@/features/marketing/components/Reviews';
import { AboutUs } from '@/features/marketing/components/AboutUs';
import { FAQ } from '@/features/marketing/components/FAQ';
import { SEO } from '@/components/shared/SEO';
import { StructuredData } from '@/components/shared/StructuredData';


export default function LandingPage() {
  return (
    <>
      {/* SEO metadata */}
      <SEO
        title="Job Application Automation in India for Students and Freshers"
        description="ApplyOne is a job application automation platform for students, freshers, and professionals. Browse verified Indian jobs and internships free. Explore paid application matching, preparation and authorized background automation when available."
        canonical="https://www.applyone.co.in/"
        
      />

      {/* Structured data for search engines */}
      <StructuredData />

      {/* Existing landing page design */}
      <div className="flex flex-col">
        <Hero />
        <Features />
        <Pricing />
        <Reviews />
        <Resources />
        <FAQ />
        <AboutUs />
      </div>
    </>
  );
}