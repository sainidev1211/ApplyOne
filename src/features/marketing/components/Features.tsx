import React from 'react';
import { motion } from 'framer-motion';
import { Card, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Container } from '@/components/ui/Container';

interface FeatureItem {
  title: string;
  description: string;
  isComingSoon?: boolean;
}

const features: FeatureItem[] = [
  {
    title: 'Application Agent',
    description: 'Paid automation prepares matching applications in a private queue, review each role and send only through authorized integrations.',
  },
  {
    title: 'Internship Finder',
    description: 'Designed specifically for students seeking summer, winter, and year-round corporate training terms.',
  },
  {
    title: 'Part-Time Jobs',
    description: 'Filter opportunities by employment type, location and remote, hybrid or onsite preference.',
  },
  {
    title: 'AI Resume Matching',
    description: 'Evaluate your saved resume against a target job description and review keyword suggestions.',

  },
  {
    title: 'Smart Application Tracking',
    description: 'See employer, position, date, verified receipt and status without counting unconfirmed attempts.',

  },
  {
    title: 'Fast & Secure Platform',
    description: 'Your private profile stays in your account. Optional owner-only Drive backup requires explicit consent.',
  },
];

export function Features() {
  const containerVariants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: 0.1,
      },
    },
  };

  const cardVariants = {
    hidden: { opacity: 0, y: 30 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' as const } },
  };

  return (
    <section id="features" className="py-20 bg-white dark:bg-bg-dark transition-colors duration-300">
      <Container>
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-16 space-y-4">
          <div className="inline-flex items-center justify-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-blue-700">
            Platform Features
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-text-primary-light dark:text-text-primary-dark">
            Designed for the{' '}
            <span className="bg-gradient-to-r from-blue-600 to-cyan-600 bg-clip-text text-transparent">
              Modern Candidate
            </span>
          </h2>
          <p className="text-base sm:text-lg text-text-secondary-light dark:text-text-secondary-dark">
            Make informed application decisions from one workspace without bypassing employer requirements.
          </p>
        </div>

        {/* Feature Grid */}
        <motion.div
          variants={containerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: '-50px' }}
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
        >
          {features.map((feat, idx) => (
            <motion.div key={idx} variants={cardVariants}>
              <Card hoverable className="h-full text-left flex flex-col justify-between border-border-light dark:border-border-dark bg-white dark:bg-card-dark">
                <CardContent className="space-y-4 p-6">

                  {/* Title & Description */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <h3 className="text-xl font-bold text-text-primary-light dark:text-text-primary-dark">
                        {feat.title}
                      </h3>
                      {feat.isComingSoon && (
                        <Badge variant="secondary">Soon</Badge>
                      )}
                    </div>
                    <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark leading-relaxed">
                      {feat.description}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </motion.div>
      </Container>
    </section>
  );
}
