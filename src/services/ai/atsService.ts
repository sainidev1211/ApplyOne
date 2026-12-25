import { atsApi, resumeApi } from '@/services/api/apiClient';

export interface AtsAnalysisResult {
  score: number;
  strengths: string[];
  weaknesses: string[];
  missingKeywords: string[];
  formattingIssues: string[];
  scoreReason: string[];
  jdMatchScore: number | null;
  matchedKeywords: string[];
  suggestions: string[];
  targetTermCount: number;
  matchedTermCount: number;
  targetSource?: {kind:string;verified:boolean;title?:string;company?:string;url?:string;source?:string;descriptionTruncated?:boolean};
}

/** Runs ATS only against the authenticated user's saved, uploaded resume. */
export async function analyzeSavedResumeWithAi(jobDescription?: string,jobId?:string): Promise<AtsAnalysisResult> {
  const resumes = await resumeApi.getAll();
  const resume = resumes.find((item) => item.isDefault) || resumes[0];
  if (!resume) throw new Error('Upload a resume first. ATS analysis only uses your saved resume.');
  const data: any = await atsApi.analyze(resume.id,jobDescription,jobId);
  return {
    score: Number(data.atsScore ?? 0),
    strengths: Array.isArray(data.strengths) ? data.strengths : [],
    weaknesses: Array.isArray(data.weaknesses) ? data.weaknesses : (data.suggestions || []),
    missingKeywords: Array.isArray(data.missingSkills) ? data.missingSkills : [],
    formattingIssues: Array.isArray(data.formattingIssues) ? data.formattingIssues : [],
    scoreReason: Array.isArray(data.scoreReason) ? data.scoreReason : [],
    jdMatchScore: typeof data.jdMatchScore === "number" ? data.jdMatchScore : null,
    matchedKeywords: Array.isArray(data.matchedKeywords) ? data.matchedKeywords : [],
    suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
    targetTermCount: Number(data.targetTermCount || 0),
    matchedTermCount: Number(data.matchedTermCount || 0),
    targetSource: data.targetSource,
  };
}
