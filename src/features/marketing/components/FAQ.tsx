import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Container } from '@/components/ui/Container';
import { Card } from '@/components/ui/Card';

const faqs = [
  {
    question: 'How does ApplyOne automate my job search?',
    answer:
      'With an active verified paid subscription, confirm your target roles and skills, enable the agent and review matching jobs. The queue prepares applications. You approve authorized submissions or complete the employer form yourself.',
  },
  {
    question: 'How do you optimize my resume for each job?',
    answer:
      'The ATS evaluator suggests improvements based on your saved resume and optional job description. A suggested score is not a verified employer ATS result.',
  },
  {
    question: 'Do I have control over where my applications are sent?',
    answer:
      'Set target roles, true skills, locations, employment type and work mode. Choose a daily preparation limit and review eligibility for each job before approving submission.',
  },
  {
    question: 'Is my personal data secure?',
    answer:
      'Your user account and optional private Drive archive are access restricted. Drive storage requires separate opt-in, can be revoked, and does not authorize an employer submission. Your profile is sent to an employer only after specific approval.',
  },
  {
    question: 'What happens after an application is submitted?',
    answer:
      'The dashboard shows company, position, date and status. Only confirmed employer API responses count as verified; self-reported and uncertain attempts are kept separate.',
  },
];

export function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const toggleFaq = (index: number) => {
    setOpenIndex(openIndex === index ? null : index);
  };

  return (
    <section id="faqs" className="py-20 bg-slate-50 transition-colors duration-300">
      <Container>
        <div className="text-center max-w-3xl mx-auto mb-16 space-y-4">
          <div className="inline-flex items-center justify-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-blue-700">
            Support &amp; Answers
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-text-primary-light">
            Frequently Asked{' '}
            <span className="bg-gradient-to-r from-blue-600 to-cyan-600 bg-clip-text text-transparent">
              Questions
            </span>
          </h2>
          <p className="text-base sm:text-lg text-text-secondary-light">
            Everything you need to know about how we streamline your career growth.
          </p>
        </div>

        <div className="max-w-3xl mx-auto space-y-4">
          {faqs.map((faq, index) => (
            <Card key={index} className="overflow-hidden border border-border-light bg-white">
              <button
                onClick={() => toggleFaq(index)}
                className="w-full px-6 py-4 flex items-center justify-between focus:outline-none focus:bg-slate-100 hover:bg-slate-50 transition-colors text-left"
              >
                <span className="font-semibold text-lg text-text-primary-light">
                  {faq.question}
                </span>
                <span className="ml-6 flex-shrink-0 text-primary">
                  <svg
                    className={`w-6 h-6 transform transition-transform duration-200 ${
                      openIndex === index ? 'rotate-180' : ''
                    }`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </span>
              </button>
              <AnimatePresence>
                {openIndex === index && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.3 }}
                  >
                    <div className="px-6 pb-4 text-text-secondary-light leading-relaxed">
                      {faq.answer}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </Card>
          ))}
        </div>
      </Container>
    </section>
  );
}
