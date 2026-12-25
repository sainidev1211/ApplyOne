import React, { useEffect, useState } from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {liveJobsApi,type LiveJobDetail} from '@/services/api/apiClient';
import {safeEmployerLink} from '@/components/shared/ManualApplicationForm';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { TextArea } from '@/components/ui/TextArea';
import { SEO } from '@/components/shared/SEO';
import { toast } from '@/store/toastStore';
import { motion, AnimatePresence } from 'framer-motion';
import { analyzeSavedResumeWithAi, AtsAnalysisResult } from '@/services/ai/atsService';

export default function AtsChecker() {
  const [params,setParams]=useSearchParams();
  const jobId=params.get('jobId')||'';
  const [selected,setSelected]=useState<{id:string;job?:LiveJobDetail;error?:string}|null>(null);
  const target=selected?.id===jobId?selected:null;
  const official=target?.job;
  useEffect(()=>{if(!jobId)return;let alive=true;liveJobsApi.detail(jobId).then(job=>{if(alive)setSelected({id:jobId,job});}).catch(()=>{if(alive)setSelected({id:jobId,error:'The official employer listing is stale or unavailable.'});});return()=>{alive=false;};},[jobId]);
  const [jobDescription, setJobDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AtsAnalysisResult | null>(null);

  // Run ATS Analysis
  const handleAnalyze = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if(jobId&&!official?.descriptionAvailable){setError('The official description is unavailable. No job-specific score can be calculated.');return;}
    setLoading(true);
    setError(null);

    try {
      const data = await analyzeSavedResumeWithAi(jobId?undefined:jobDescription.trim()||undefined,jobId||undefined);

      setResult(data);
      toast.success(`Resume analysis complete! Readiness score: ${data.score}/100`, 'Analysis Success');

    } catch (err: any) {
      console.error('ATS Analysis Error:', err);
      const errMsg = err.message || 'ATS evaluation failed. Please check your connection and retry.';
      setError(errMsg);
      toast.error(errMsg, 'Analysis Failed');
    } finally {
      setLoading(false);
    }
  };

  const getScoreBadge = (score: number) => {
    if (score >= 75) return { variant: 'success' as const, label: 'High text-readiness score' };
    if (score >= 50) return { variant: 'warning' as const, label: 'Moderate text readiness' };
    return { variant: 'accent' as const, label: 'Review recommended' };
  };

  return (
    <>
      <SEO title="ATS Score Checker" description="Privately compare your saved resume with a specific job description." />
      <div className="space-y-8 text-left max-w-5xl mx-auto pb-12">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border-light dark:border-border-dark pb-6">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-text-primary-light dark:text-text-primary-dark">
              ATS Resume Evaluator
            </h1>
            <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-1">
              Local text analysis of target-job keywords, section structure, contact detection, and evidence indicators. This is not an employer’s ATS score or a hiring prediction.
            </p>
          </div>
          <Badge variant="info" className="self-start md:self-auto py-1 px-3">
            Private local analysis
          </Badge>
        </div>

        {/* Input Form Section */}
        <Card className="p-6 md:p-8 border border-border-light dark:border-border-dark bg-white dark:bg-card-dark shadow-md space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-border-light dark:border-border-dark pb-4">
            <h2 className="text-lg font-bold text-text-primary-light dark:text-text-primary-dark">
              1. Analyze Your Saved Resume
            </h2>
            <span className="text-xs text-text-secondary-light dark:text-text-secondary-dark">Uses the resume currently saved to your account</span>
          </div>

          <div className="max-w-3xl space-y-2">{jobId?<div className="space-y-3"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">Selected role-specific employer description</h3><Button size="sm" variant="outline" disabled={loading} onClick={()=>{setParams({});setResult(null);setError(null);}}>Remove selected target</Button></div>{!target?<p role="status">Loading official listing…</p>:target.error?<p role="alert" className="text-red-600">{target.error}</p>:official?<><p className="font-semibold">{official.title} · {official.company.name}</p><p className="text-xs">Source: {official.sourceName}. The server uses role-specific text from this exact posting, not generated requirements or repeated company background.</p>{official.descriptionAvailable?<p className="max-h-72 overflow-y-auto rounded-lg border border-border-light dark:border-border-dark p-4 text-sm whitespace-pre-line">{official.description}</p>:<p role="alert" className="text-sm font-semibold">Description unavailable. No job-specific score is available.</p>}{safeEmployerLink(official.applyUrl)&&<a href={safeEmployerLink(official.applyUrl)!} target="_blank" rel="noopener noreferrer" className="text-primary underline text-sm">Read official listing ↗</a>}</>:null}</div>:<>
              <label className="block text-xs font-bold text-text-primary-light dark:text-text-primary-dark uppercase tracking-wider">
                Your own employer job description <span className="text-text-secondary-light font-normal">(Optional, unverified paste)</span>
              </label>
              <textarea
                maxLength={12000}
                rows={10}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the actual employer posting exactly, or select a live job below."
                className="w-full p-4 text-xs font-sans bg-slate-50 dark:bg-bg-dark border border-border-light dark:border-border-dark rounded-xl focus:outline-none focus:ring-2 focus:ring-primary text-text-primary-light dark:text-text-primary-dark transition-all"
              />
              <span className="text-xs text-text-secondary-light dark:text-text-secondary-dark block text-right">
                {jobDescription.length} characters
              </span><Link to="/dashboard/manual" className="text-primary text-sm font-semibold underline">Browse real jobs and select their official description →</Link></>}
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border-light dark:border-border-dark">
            {!jobId&&jobDescription && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setJobDescription('');
                  setResult(null);
                  setError(null);
                }}
              >
                Clear Inputs
              </Button>
            )}
            <Button
              variant="gradient"
              size="lg"
              onClick={handleAnalyze}
              loading={loading}
              disabled={loading||Boolean(jobId&&!official?.descriptionAvailable)}
            >
              {loading ? 'Evaluating Resume...' : 'Run resume evaluation'}
            </Button>
          </div>
        </Card>

        {/* LOADING STATE */}
        {loading && (
          <Card className="p-12 border border-border-light dark:border-border-dark bg-white dark:bg-card-dark shadow-lg text-center space-y-6 animate-pulse">
            <div className="flex justify-center">
              <div className="h-16 w-16 border-4 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-text-primary-light dark:text-text-primary-dark">
                Analyzing your saved resume locally...
              </h3>
              <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark max-w-sm mx-auto">
                Extracting resume text and calculating specific evidence-based alignment. Your resume is not sent to an external AI provider.
              </p>
            </div>
          </Card>
        )}

        {/* ERROR STATE WITH RETRY */}
        {error && !loading && (
          <Card className="p-8 border border-red-500/40 bg-red-50/20 dark:bg-red-950/20 shadow-md text-left space-y-4">
            <div className="flex items-start gap-4">
              <span className="text-2xl">⚠️</span>
              <div className="space-y-1 flex-1">
                <h3 className="text-base font-bold text-red-900 dark:text-red-300">
                  ATS Evaluation Failed
                </h3>
                <p className="text-xs text-red-700 dark:text-red-400">
                  {error}
                </p>
              </div>
              <Button variant="primary" size="sm" onClick={() => handleAnalyze()}>
                🔄 Retry Analysis
              </Button>
            </div>
          </Card>
        )}

        {/* RESULTS SECTION */}
        {result && !loading && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="space-y-8"
          >
            {/* Top Score Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

              {/* Radial Progress Score Box */}
              <Card className="p-8 border border-border-light dark:border-border-dark bg-white dark:bg-card-dark shadow-md flex flex-col items-center justify-center text-center">
                <span className="text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark mb-4">
                  Resume readiness estimate
                </span>
                <div className="relative h-44 w-44 flex items-center justify-center mb-4">
                  <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                    <circle
                      className="text-slate-100 dark:text-slate-800"
                      strokeWidth="10"
                      stroke="currentColor"
                      fill="transparent"
                      r="38"
                      cx="50"
                      cy="50"
                    />
                    <circle
                      className={
                        result.score >= 75
                          ? 'text-emerald-500'
                          : result.score >= 50
                          ? 'text-amber-500'
                          : 'text-red-500'
                      }
                      strokeWidth="10"
                      strokeDasharray={238.76}
                      strokeDashoffset={238.76 - (238.76 * result.score) / 100}
                      strokeLinecap="round"
                      stroke="currentColor"
                      fill="transparent"
                      r="38"
                      cx="50"
                      cy="50"
                    />
                  </svg>
                  <div className="absolute flex flex-col items-center justify-center">
                    <span className="text-4xl font-black text-text-primary-light dark:text-text-primary-dark">
                      {result.score}
                    </span>
                    <span className="text-xs text-text-secondary-light dark:text-text-secondary-dark font-bold uppercase tracking-wider">
                      Out of 100
                    </span>
                  </div>
                </div>

                <Badge variant={getScoreBadge(result.score).variant} className="px-3 py-1 text-xs font-bold uppercase">
                  {getScoreBadge(result.score).label}
                </Badge>
              </Card>

              {/* Strengths & Weaknesses Quick Overview */}
              <Card className="lg:col-span-2 p-6 md:p-8 border border-border-light dark:border-border-dark bg-white dark:bg-card-dark shadow-md text-left flex flex-col justify-between space-y-6">
                <div>
                  <h3 className="text-lg font-bold text-text-primary-light dark:text-text-primary-dark">
                    Key Evaluation Breakdown
                  </h3>
                  <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark mt-0.5">
                    Evidence detected in the saved resume and items to review.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Strengths */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <span>✓</span> Key Strengths ({result.strengths.length})
                    </h4>
                    <ul className="space-y-2">
                      {result.strengths.map((item, idx) => (
                        <li key={idx} className="text-xs text-text-secondary-light dark:text-text-secondary-dark leading-relaxed flex items-start gap-2">
                          <span className="text-emerald-500 font-bold flex-shrink-0">•</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Weaknesses */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                      <span>⚠️</span> Areas for Improvement ({result.weaknesses.length})
                    </h4>
                    <ul className="space-y-2">
                      {result.weaknesses.map((item, idx) => (
                        <li key={idx} className="text-xs text-text-secondary-light dark:text-text-secondary-dark leading-relaxed flex items-start gap-2">
                          <span className="text-amber-500 font-bold flex-shrink-0">•</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="border-t border-border-light dark:border-border-dark pt-4 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-primary">Target-job alignment</h4>{result.targetSource?.kind==='OFFICIAL_EMPLOYER'?<p className="text-xs font-semibold">Official source: {result.targetSource.company} · {result.targetSource.title}{result.targetSource.descriptionTruncated?' · First 12,000 characters':''}</p>:result.targetSource?.kind==='CANDIDATE_SUPPLIED'?<p className="text-xs">Source: your pasted text, not verified against an employer board.</p>:<p className="text-xs">No employer job description used; general document readability only.</p>}
                  {result.jdMatchScore === null ? (
                    <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">No job-specific alignment score. Provide a usable job description to compare target terms.</p>
                  ) : (
                    <>
                      <p className="text-sm font-semibold">{result.jdMatchScore}% weighted target-term coverage · {result.matchedTermCount}/{result.targetTermCount} detected</p>
                      <div className="flex flex-wrap gap-2">
                        {result.matchedKeywords.map((term) => <span key={term} className="px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300">{term}</span>)}
                      </div>
                    </>
                  )}
                </div>
                {result.scoreReason.length > 0 && (
                  <div className="border-t border-border-light dark:border-border-dark pt-5 space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-primary">Why this score</h4>
                    <ul className="space-y-2">
                      {result.scoreReason.map((reason, index) => (
                        <li key={index} className="text-xs text-text-secondary-light dark:text-text-secondary-dark flex gap-2"><span className="text-primary">•</span>{reason}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            </div>

            {result.suggestions.length > 0 && (
              <Card className="p-6 space-y-3">
                <h3 className="text-base font-bold">Suggested next steps</h3>
                <ul className="list-disc list-inside text-sm space-y-1">
                  {result.suggestions.map((suggestion, i) => <li key={i}>{suggestion}</li>)}
                </ul>
              </Card>
            )}
            {/* Detailed Lists Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

              {/* Missing Keywords List */}
              <Card className="p-6 md:p-8 border border-border-light dark:border-border-dark bg-white dark:bg-card-dark shadow-md text-left space-y-4">
                <h3 className="text-base font-bold text-text-primary-light dark:text-text-primary-dark flex items-center gap-2">
                  Target terms not detected ({result.missingKeywords.length})
                </h3>
                <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">
                  These terms were extracted from the supplied job description, not found in your resume text. Include them only if your experience supports them.
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  {result.missingKeywords.length > 0 ? (
                    result.missingKeywords.map((kw, i) => (
                      <span
                        key={i}
                        className="px-3 py-1.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-300 text-xs font-semibold rounded-lg"
                      >
                        + {kw}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-emerald-600 font-medium">No unmatched target terms detected, or no usable job description supplied.</span>
                  )}
                </div>
              </Card>

              {/* Formatting & Structure */}
              <Card className="p-6 md:p-8 border border-border-light dark:border-border-dark bg-white dark:bg-card-dark shadow-md text-left space-y-4">
                <h3 className="text-base font-bold text-text-primary-light dark:text-text-primary-dark flex items-center gap-2">
                  Text structure & readability checks ({result.formattingIssues.length})
                </h3>
                <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">
                  These checks use extracted text, not the PDF's visual layout.
                </p>
                <ul className="space-y-2.5 pt-1">
                  {result.formattingIssues.map((issue, i) => (
                    <li key={i} className="text-xs text-text-secondary-light dark:text-text-secondary-dark leading-relaxed flex items-start gap-2.5">
                      <span className="text-primary dark:text-blue-400 font-bold flex-shrink-0">→</span>
                      <span>{issue}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </motion.div>
        )}
      </div>
    </>
  );
}
