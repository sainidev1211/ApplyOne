import React from 'react';
import { Outlet, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ROUTES } from '@/config/appConfig';
import { Logo } from '@/components/shared/Logo';

export function AuthLayout() {
  return (
    <div className="relative min-h-screen flex items-center justify-center bg-bg-light dark:bg-bg-dark px-4 py-12 sm:px-6 lg:px-8 overflow-hidden transition-colors duration-300">
      
      <div className="w-full max-w-md space-y-8 z-10">
        
        {/* Brand Header */}
        <div className="text-center">
          <Link to={ROUTES.HOME} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg">
            <Logo iconSize="h-10 w-10" textClass="text-2xl" />
          </Link>
        </div>

        {/* Auth Glass Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className="bg-white dark:bg-card-dark border border-border-light dark:border-border-dark/85 rounded-2xl shadow-sm p-5 sm:p-8 space-y-6"
        >
          <Outlet />
        </motion.div>


      </div>
    </div>
  );
}
