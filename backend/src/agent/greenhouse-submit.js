'use strict';
// Official employer-approved Job Board API: https://developers.greenhouse.io/job-board.html#submit-an-application
// Only boards explicitly configured by their owners are eligible. Never scrape or bypass employer forms.
function target(task, config = process.env.GREENHOUSE_AUTHORIZED_BOARDS) {
  try {
    if (task.sourceName !== 'GREENHOUSE' || !config) return null;
    const url = new URL(task.applicationUrl);
    const [board, section, id] = url.pathname.split('/').filter(Boolean);
    if (
      url.protocol !== 'https:' ||
      !['job-boards.greenhouse.io', 'boards.greenhouse.io'].includes(
        url.hostname,
      ) ||
      section !== 'jobs' ||
      !/^\d+$/.test(id) ||
      !/^[a-zA-Z0-9_-]+$/.test(board)
    )
      return null;
    const keys = JSON.parse(config);
    if (
      !Object.hasOwn(keys, board) ||
      typeof keys[board] !== 'string' ||
      !keys[board]
    )
      return null;
    return {
      endpoint: `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}`,
      id,
      key: keys[board],
    };
  } catch {
    return null;
  }
}
const fields = new Set(['first_name', 'last_name', 'email', 'phone', 'resume']);
function requiresHandoff(job, supported) {
  if (!Array.isArray(job.questions)) return true;
  if (
    [
      'location_questions',
      'compliance',
      'data_compliance',
      'demographic_questions',
    ].some((k) =>
      Array.isArray(job[k])
        ? job[k].length > 0
        : job[k] && Object.keys(job[k]).length > 0,
    )
  )
    return true;
  // Explicit required fields must be supported; unknown custom or assessment fields go to personal form.
  if (job.questions.some((q) => q.required && !Array.isArray(q.fields)))
    return true;
  return job.questions.some(
    (q) =>
      q.required &&
      !q.fields.some((f) => fields.has(f.name) && supported[f.name]),
  );
}
async function submit(task, candidate, options = {}) {
  const t = target(task, options.config);
  if (!t)
    return {
      state: 'HANDOFF_REQUIRED',
      reason: 'No employer-authorized submission integration configured.',
    };
  const fetcher = options.fetcher || fetch;
  try {
    const response = await fetcher(`${t.endpoint}?questions=true`, {
      signal: AbortSignal.timeout(7000),
      redirect: 'error',
    });
    if (!response.ok)
      return {
        state: 'HANDOFF_REQUIRED',
        reason: 'Employer application could not be verified as open.',
      };
    const job = await response.json();
    if (
      String(job.id) !== t.id ||
      (job.title && String(job.title).trim() !== task.title)
    )
      return {
        state: 'HANDOFF_REQUIRED',
        reason: 'Employer posting changed; review the official form.',
      };
    if (
      requiresHandoff(job, {
        first_name: candidate.firstName,
        last_name: candidate.lastName,
        email: candidate.email,
        phone: candidate.phone,
        resume: candidate.resumeBytes?.length,
      })
    )
      return {
        state: 'HANDOFF_REQUIRED',
        reason:
          'Employer requires custom questions or personal consent. Complete them yourself.',
      };
  } catch {
    return {
      state: 'HANDOFF_REQUIRED',
      reason: 'Employer application form unavailable; no submission attempted.',
    };
  }
  if (
    !candidate.firstName ||
    !candidate.lastName ||
    !candidate.email ||
    !candidate.phone ||
    !candidate.resumeBytes?.length ||
    candidate.resumeBytes.length > 10 * 1024 * 1024
  )
    return {
      state: 'HANDOFF_REQUIRED',
      reason:
        'Required confirmed applicant information or resume is unavailable.',
    };
  const form = new FormData();
  for (const [k, v] of Object.entries({
    first_name: candidate.firstName,
    last_name: candidate.lastName,
    email: candidate.email,
    phone: candidate.phone,
  }))
    form.set(k, v);
  form.set(
    'resume',
    new Blob([candidate.resumeBytes], { type: candidate.mimeType }),
    candidate.fileName,
  );
  if(options.beforeDispatch){
    let permitted=false;
    try{permitted=await options.beforeDispatch();}catch{}
    if(!permitted)return {state:'HANDOFF_REQUIRED',reason:'Paid automation entitlement unavailable before dispatch; no employer application was sent.'};
  }
  try {
    const posted = await fetcher(t.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${t.key}:`).toString('base64')}`,
      },
      body: form,
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
    if (!posted.ok)
      return {
        state: 'UNCERTAIN',
        reason: `Employer submission returned HTTP ${posted.status}. Do not resubmit until confirmed.`,
      };
    const receipt = await posted.json().catch(() => null);
    const ref =
      receipt &&
      (typeof receipt.id === 'number' || typeof receipt.id === 'string'
        ? String(receipt.id)
        : typeof receipt.application_id === 'number' ||
            typeof receipt.application_id === 'string'
          ? String(receipt.application_id)
          : '');
    if (ref && !/^[a-zA-Z0-9_-]{1,120}$/.test(ref))
      return {
        state: 'UNCERTAIN',
        reason: 'Employer response could not be verified; do not resend.',
      };
    if (ref || receipt?.success === true)
      return {
        state: 'VERIFIED_SUBMITTED',
        reason: 'Employer’s authorized API accepted the application.',
        receipt: ref || 'Employer API success response',
      };
    return {
      state: 'UNCERTAIN',
      reason:
        'Employer response did not provide an explicit receipt. Do not resubmit until confirmed.',
    };
  } catch {
    return {
      state: 'UNCERTAIN',
      reason:
        'Submission transport ended without reliable confirmation. Do not retry automatically.',
    };
  }
}
module.exports = { target, requiresHandoff, submit };
