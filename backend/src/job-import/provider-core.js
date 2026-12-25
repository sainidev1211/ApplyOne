'use strict';
const { createHash } = require('node:crypto');
const {plainDescription}=require('./plain-description.js');
const {roleDescriptions,hasRoleEvidence}=require('./role-description.js');
// Only fixed official public ATS APIs are contacted. A configured board URL supplies a board slug, never an arbitrary fetch target.
function sourceEndpoint(provider, boardUrl) {
  const url = new URL(boardUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash)
    throw Error('Invalid board URL');
  const parts = url.pathname.split('/').filter(Boolean);
  let slug;
  switch (provider) {
    case 'GREENHOUSE':
      if (
        ['boards.greenhouse.io', 'job-boards.greenhouse.io'].includes(
          url.hostname,
        )
      )
        slug = parts.length === 1 ? parts[0] : undefined;
      if (
        url.hostname === 'boards-api.greenhouse.io' &&
        parts[0] === 'v1' &&
        parts[1] === 'boards' && (parts.length === 3 || (parts.length === 4 && parts[3] === 'jobs'))
      )
        slug = parts[2];
      if (!slug || !/^[a-zA-Z0-9_-]+$/.test(slug))
        throw Error('Expected an official Greenhouse board URL');
      return `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`;
    case 'LEVER':
      if (url.hostname === 'jobs.lever.co' && parts.length === 1) slug = parts[0];
      if (
        url.hostname === 'api.lever.co' &&
        parts[0] === 'v0' &&
        parts[1] === 'postings' && parts.length === 3
      )
        slug = parts[2];
      if (!slug || !/^[a-zA-Z0-9_-]+$/.test(slug))
        throw Error('Expected an official Lever board URL');
      return `https://api.lever.co/v0/postings/${slug}?mode=json`;
    default:
      throw Error('Unsupported job provider');
  }
}
function stableId(companyId, provider, externalId) {
  const h = createHash('sha256')
    .update(`${companyId}|${provider}|${externalId}`)
    .digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const listSkills = (description) =>
  [
    'Python',
    'JavaScript',
    'TypeScript',
    'React',
    'Next.js',
    'Node.js',
    'SQL',
    'Java',
    'FastAPI',
    'Git',
    'Docker',
    'AWS',
    'PostgreSQL',
    'MongoDB',
    'REST',
    'Machine Learning',
    'HTML',
    'CSS',
    'Figma',
    'Linux',
    'Kubernetes',
    'Go',
    'C++',
  ].filter((skill) => {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(
      '(?:^|[^a-zA-Z0-9])' + escaped + '(?:$|[^a-zA-Z0-9])',
      'i',
    ).test(description);
  });
function boardSlug(provider, boardUrl) {
  const parts = new URL(sourceEndpoint(provider, boardUrl)).pathname.split('/').filter(Boolean);
  return parts[2];
}
function belongsToBoard(provider, boardUrl, listingUrl, externalId) {
  try {
    const u = new URL(listingUrl); const parts = u.pathname.split('/').filter(Boolean);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || parts[0] !== boardSlug(provider, boardUrl)) return false;
    if (provider === 'LEVER') return u.hostname === 'jobs.lever.co' && parts.length >= 2 && parts.length <= 3 && (parts.length === 2 || parts[2] === 'apply') && (!externalId || parts[1] === String(externalId));
    return ['boards.greenhouse.io','job-boards.greenhouse.io'].includes(u.hostname) && parts.length === 3 && parts[1] === 'jobs' && (!externalId || parts[2] === String(externalId));
  } catch { return false; }
}
// Complete provider-supplied description only; Lever stores requirement lists and
// additional prose separately from its opening description. Preserve actual text.
function sourceDescription(provider,j) {
  const str=value=>typeof value==='string'?plainDescription(value):'';
  const first=values=>values.map(str).find(Boolean)||'';
  if(provider==='GREENHOUSE')return first([j.content,j.descriptionPlain,j.description]);
  const parts=[first([j.descriptionPlain,j.description,j.content])];
  if(Array.isArray(j.lists))for(const item of j.lists.slice(0,100)) {
    if(!item||typeof item!=='object')continue;
    const body=first([item.content,item.contentPlain]);
    if(body)parts.push([str(item.text),body].filter(Boolean).join('\n'));
  }
  parts.push(first([j.additionalPlain,j.additional]));
  return parts.filter(Boolean).join('\n\n').slice(0,50000);
}
// Exact shared text across distinctly named roles is not role-specific. A
// legitimate same-title/location variant keeps its employer-authored text.
function suppressAmbiguousDescriptions(jobs) {
  const groups=new Map();
  for(const job of jobs) {
    const text=job.description.replace(/\s+/g,' ').trim();
    if(!text)continue;
    const key=createHash('sha256').update(text).digest('hex');
    const group=groups.get(key)||[];
    group.push(job);groups.set(key,group);
  }
  const roleKey=title=>title.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
  for(const group of groups.values()) {
    if(new Set(group.map(job=>roleKey(job.title))).size>1&&!hasRoleEvidence(group[0].description))for(const job of group){job.description='';job.skills=[];}
  }
  return jobs;
}
function normalize(provider, payload, companyId, boardUrl) {
  const items = provider === 'GREENHOUSE' ? payload.jobs : payload;
  if (!Array.isArray(items)) throw Error('Unexpected ATS response');
  if (items.length > 2000) throw Error('Board exceeds supported import size');
  if (provider === 'GREENHOUSE' && payload.meta?.total != null && Number(payload.meta.total) !== items.length) throw Error('Incomplete ATS snapshot');
  const seen = new Set();
  const jobs=items.map((j) => {
      if (!j || !j.id || typeof (j.title || j.text) !== 'string' || !(j.title || j.text).trim() || seen.has(String(j.id))) throw Error('Malformed or duplicate ATS row');
      seen.add(String(j.id));
      const isGreenhouse = provider === 'GREENHOUSE';
      const title = String(j.title || j.text).slice(0, 250);
      const description = sourceDescription(provider,j);
      const location = String(
        isGreenhouse ? j.location?.name || '' : j.categories?.location || '',
      ).slice(0, 250);
      const commitment = String(j.categories?.commitment || '');
      const typeText = `${title} ${commitment}`;
      // Never infer remote eligibility from a generic role description; location/workplace fields only.
      const modeText = String(j.workplaceType || location);
      const remoteMode = /hybrid/i.test(modeText)
        ? 'HYBRID'
        : /remote/i.test(modeText)
          ? 'REMOTE'
          : 'ONSITE';
      const employmentType = /\bintern(?:s|ship|ships)?\b/i.test(typeText)
        ? 'INTERNSHIP'
        : /part.time/i.test(typeText)
          ? 'PART_TIME'
          : /contract/i.test(typeText)
            ? 'CONTRACT'
            : /freelance/i.test(typeText)
              ? 'FREELANCE'
              : 'FULL_TIME';
      const applyUrl = String(
        j.applyUrl || j.absolute_url || j.hostedUrl || '',
      );
      let valid = false;
      try {
        const u = new URL(applyUrl);
        valid =
          u.protocol === 'https:' &&
          !u.username &&
          !u.password && !u.port &&
          [
            'boards.greenhouse.io',
            'job-boards.greenhouse.io',
            'jobs.lever.co',
          ].includes(u.hostname);
      } catch {}
      if (!valid || (boardUrl && !belongsToBoard(provider, boardUrl, applyUrl, j.id))) throw Error('Invalid listing link in ATS snapshot');
      return {
        id: stableId(companyId, provider, j.id),
        companyId,
        title,
        description,
        location,
        employmentType,
        remoteMode,
        applyUrl,
        sourceUrl: applyUrl,
        sourceName: provider,
        skills: listSkills(description),
        status: 'ACTIVE',
      };
    });
  const descriptions=roleDescriptions(jobs);
  for(let i=0;i<jobs.length;i++){jobs[i].description=descriptions[i];jobs[i].skills=listSkills(descriptions[i]);}
  return suppressAmbiguousDescriptions(jobs);
}
async function fetchBoard(provider, boardUrl, companyId, fetcher = fetch) {
  const url = sourceEndpoint(provider, boardUrl);
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok || response.status === 206 || response.headers?.get('content-range') || /rel=["']?next/i.test(response.headers?.get('link') || '')) throw Error(`Incomplete or unsuccessful ATS response (${response.status})`);
  const contentLength = Number(response.headers?.get('content-length') || 0);
  if (contentLength > 10 * 1024 * 1024) throw Error('ATS response too large');
  const result = await response.text();
  if (result.length > 10 * 1024 * 1024) throw Error('ATS response too large');
  return normalize(provider, JSON.parse(result), companyId, boardUrl);
}
module.exports = { sourceEndpoint, stableId, normalize, fetchBoard, belongsToBoard, listSkills, sourceDescription, suppressAmbiguousDescriptions };
