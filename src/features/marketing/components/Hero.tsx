import React from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { ROUTES } from '@/config/appConfig';
import { Button } from '@/components/ui/Button';
import { Container } from '@/components/ui/Container';

export function Hero() {
  return (
    <section className="relative min-h-[65svh] flex items-center justify-center pt-24 pb-16 overflow-hidden bg-white dark:bg-bg-dark transition-colors duration-300">
      
      <Container className="relative z-10 text-center space-y-8 max-w-4xl">

        {/* Hero Title */}
        <div className="space-y-4">
          <motion.h1
  initial={{ opacity: 0, y: 20 }}
  animate={{ opacity: 1, y: 0 }}
  transition={{ duration: 0.6, delay: 0.1 }}
  className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-slate-900 dark:text-white"
>
  Job application automation for India.{' '}
  <span className="bg-gradient-to-r from-blue-600 to-cyan-600 bg-clip-text text-transparent">
    Spend less time on repeated applications.
  </span>
</motion.h1>

          {/* Hero Copy */}
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="text-base sm:text-xl text-text-secondary-light dark:text-text-secondary-dark max-w-2xl mx-auto leading-relaxed"
          >
            A career workspace for students, freshers and professionals. Discover relevant roles, prepare applications and track verified submissions. Free manual tools help you get started. Paid automation helps discover and prepare relevant matches, prevents duplicate company submissions, and tracks verified outcomes. You control which applications are authorized.
          </motion.p>
        </div>

        {/* CTAs */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3 }}
          className="flex flex-col sm:flex-row items-center justify-center gap-4"
        >
          <Link to={ROUTES.SIGNUP} className="w-full sm:w-auto">
            <Button variant="gradient" size="lg" className="w-full sm:w-auto px-8">
              Create free account
            </Button>
          </Link>
          <Link to="/job-application-automation" className="w-full sm:w-auto">
            <Button variant="outline" size="lg" className="w-full sm:w-auto px-8">
              See how paid automation works
            </Button>
          </Link>
        </motion.div>
      </Container>
    </section>
  );
}
