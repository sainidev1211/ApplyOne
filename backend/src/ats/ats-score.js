'use strict';
// Local, transparent text-alignment heuristic, not an employer ATS or a hiring decision.
const STOP = new Set(('about above across after also among and are as at be been being below between both but by can could do does doing during each either even every for from had has have having help here how i if in into is it its job join like may more most must need not of on one only or other our own please role should since so some such take than that the their them then there these they this those through to too under upon use using used very was we were what when where which while who will with within would you your work working company team candidate position opportunity apply required preferred responsibilities requirements skills experience years including looking strong excellent good ability knowledge related relevant ideal proficiency proficient familiar familiarity plus minimum maximum degree qualification qualifications responsible based').split(' '));
const ALIASES = [
  [/\bnode\s*\.\s*js\b|\bnodejs\b/g, 'node.js'],
  [/\breact\s*\.\s*js\b|\breactjs\b/g, 'react'],
  [/\bnext\s*\.\s*js\b|\bnextjs\b/g, 'next.js'],
  [/\bvue\s*\.\s*js\b|\bvuejs\b/g, 'vue'],
  [/\bpostgres(?:ql)?\b/g, 'postgresql'],
  [/\bms\s+excel\b|\bmicrosoft\s+excel\b/g, 'excel'],
  [/\bjavascript\b|\bjava\s+script\b/g, 'javascript'],
  [/\btypescript\b|\btype\s+script\b/g, 'typescript'],
  [/\bmachine\s+learning\b/g, 'machine-learning'],
  [/\bdeep\s+learning\b/g, 'deep-learning'],
  [/\bdata\s+analysis\b/g, 'data-analysis'],
  [/\bci\s*\/\s*cd\b/g, 'ci/cd'],
];
const SKILLS = new Set('react javascript typescript node.js next.js vue angular html css python java c++ c# .net sql nosql mongodb postgresql mysql sqlite redis docker kubernetes aws azure gcp tensorflow pytorch scikit-learn machine-learning deep-learning data-analysis pandas numpy r excel tableau powerbi git github rest graphql api apis express nestjs django flask spring fastapi linux bash terraform ci/cd figma agile scrum jira testing jest pytest selenium accounting bookkeeping sales marketing seo analytics communication leadership research writing spanish french german hindi'.split(' '));
function tokens(text) {
  let n = String(text || '').normalize('NFKC').toLowerCase()
    .replace(/(?:https?:\/\/|www\.)[^\s]+/g, ' ')
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/g, ' ');
  for (const [pattern, alias] of ALIASES) n = n.replace(pattern, alias);
  return (n.match(/\.net\b|[a-z][a-z0-9.+#\/-]*/g) || [])
    .map(t => t.replace(/[.\/-]+$/g,''))
    .filter(t => (t.length >= 2 || SKILLS.has(t)) && !STOP.has(t));
}
function jdTerms(jd) {
  const words = tokens(jd);
  const counts = new Map();
  for (const t of words) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts].map(([term, count]) => ({
    term,
    weight: SKILLS.has(term) ? 3 : Math.min(count, 2),
    count,
  })).sort((a,b) => b.weight - a.weight || b.count - a.count || a.term.localeCompare(b.term)).slice(0, 40);
}
const clamp = n => Math.min(100, Math.max(0, Math.round(n)));
function evaluateResume(resume, jobDescription = '') {
  const full = String(resume || '').trim();
  const text = full.slice(0,24000);
  const jd = String(jobDescription || '').trim().slice(0,12000);
  const terms = jdTerms(jd);
  const resumeWords = new Set(tokens(text));
  const matched = terms.filter(t => resumeWords.has(t.term));
  const missing = terms.filter(t => !resumeWords.has(t.term));
  const totalWeight = terms.reduce((n,t) => n+t.weight,0);
  const matchedWeight = matched.reduce((n,t) => n+t.weight,0);
  const jdMatchScore = totalWeight ? clamp(matchedWeight/totalWeight*100) : null;

  const strengths = [], weaknesses = [], suggestions = [], formattingIssues = [], scoreReason = [];
  // Structural evidence only: parsed lines and recognizable conventional section headings.
  const lines = text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const headings = [
    ['skills', /^\s*(?:technical\s+)?skills\s*:?(?:\s|$)/im],
    ['experience or projects', /^\s*(?:work\s+|professional\s+)?(?:experience|employment|projects|work history|internships?)\s*:?(?:\s|$)/im],
    ['education or certifications', /^\s*(?:education|qualifications|certifications|training)\s*:?(?:\s|$)/im],
  ];
  let formatting = 25; // readable extracted text is a confirmed baseline
  for (const [label, regex] of headings) {
    if (regex.test(text)) formatting += 20;
    else formattingIssues.push('No clear '+label+' heading detected in extracted text. Add a conventional heading if relevant.');
  }
  if (lines.length >= 5 && lines.filter(l=>l.length>250).length <= lines.length/3) formatting += 15;
  else formattingIssues.push('Extracted text has few line breaks or long lines; check the original resume for readable sections.');
  const formattingScore = clamp(formatting);
  if (formattingScore >= 65) strengths.push('Recognizable section structure or readable extraction detected.');
  else weaknesses.push('Some conventional section structure is not visible in extracted text.');
  const email = /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/i.test(text);
  const phone = /(?:^|[^\d])(?:\+?\d[\d ()-]{7,17}\d)(?!\d)/m.test(text);
  const contactScore = (email ? 60 : 0) + (phone ? 40 : 0);
  if (email) strengths.push('An email address appears in your resume.');
  if (phone) strengths.push('A phone-like number appears in your resume.');
  if (!email) weaknesses.push('No email address was detected. Add one if appropriate.');
  if (!phone) suggestions.push('Check your preferred contact information; phone detection may miss international formatting.');
  const action = /\b(?:built|developed|created|designed|implemented|led|delivered|improved|reduced|increased|managed|launched|optimized|automated|tested|wrote|researched|analyzed|coordinated|maintained|deployed|achieved|supported|organized|trained|resolved)\b/gi;
  const actionCount = new Set((text.match(action)||[]).map(s=>s.toLowerCase())).size;
  // Only explicit figures linked to units/outcomes, not dates or contact numbers.
  const measure = /\b\d+(?:\.\d+)?\s*(?:%|percent\b|ms\b|seconds?\b|hours?\b|users?\b|clients?\b|customers?\b|projects?\b|records?\b|requests?\b|tickets?\b|transactions?\b|teams?\b|students?\b|reports?\b)/gi;
  const measureCount = (text.match(measure)||[]).length;
  const impactScore = clamp(Math.min(actionCount,4) * 15 + Math.min(measureCount,2) * 20);
  if (actionCount) strengths.push(actionCount+' distinct action verb(s) detected.');
  else weaknesses.push('No common outcome/action verbs detected; clarify what you actually did.');
  if (measureCount) strengths.push(measureCount+' explicit quantified example(s) detected.');
  else suggestions.push('When you have evidence, add concrete outcomes or metrics. Never invent metrics.');

  if (jdMatchScore !== null) {
    scoreReason.push('JD alignment: '+matched.length+' of '+terms.length+' selected terms detected; weighted coverage '+matchedWeight+'/'+totalWeight+' ('+jdMatchScore+'%). Known skill terms weigh 3; other terms weigh 1 or 2 by frequency, capped at 40 terms.');
    if (matched.length) strengths.push('Detected matching terms: '+matched.slice(0,6).map(t=>t.term).join(', ')+'.');
    if (missing.length) {
      weaknesses.push('Some target-job terms were not found in the extracted resume; this does not establish that you lack those skills.');
      suggestions.push('Review unmatched target terms and include only genuinely supported experience.');
    }
  } else {
    scoreReason.push(jd?'No useful terms could be extracted from the supplied description. JD alignment was not scored.':'No job description provided. This is a general document-readiness score only.');
    suggestions.push('Paste the specific job description to calculate target-keyword alignment.');
  }
  scoreReason.push('Text structure '+formattingScore+'%; contact detection '+contactScore+'%; evidence indicators '+impactScore+'%.');
  const atsScore = jdMatchScore === null
    ? clamp(.45*formattingScore + .25*contactScore + .30*impactScore)
    : clamp(.60*jdMatchScore + .15*formattingScore + .10*contactScore + .15*impactScore);
  scoreReason.push(jdMatchScore === null ? 'Formula: 45% text structure + 25% contact detection + 30% evidence indicators.' : 'Formula: 60% target-term coverage + 15% text structure + 10% contact detection + 15% evidence indicators.');
  scoreReason.push('Private local text heuristic, not employer ATS output, a hiring forecast, or proof of skill. Visual layout, synonyms, context and employer screening rules may differ.');
  if(full.length > text.length) scoreReason.push('Only the first 24,000 extracted resume characters were scored.');
  return { atsScore, formattingScore, keywordScore: jdMatchScore, contactScore, impactScore,
    jdMatchScore, matchedKeywords: matched.map(t=>t.term), missingSkills: missing.map(t=>t.term),
    strengths, weaknesses, suggestions, formattingIssues, scoreReason, method:'local-weighted-keyword-v1',
    targetTermCount:terms.length, matchedTermCount:matched.length,
  };
}
module.exports={evaluateResume, tokens, jdTerms};
