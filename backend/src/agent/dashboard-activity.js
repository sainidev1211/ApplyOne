'use strict';
const { safeUrl } = require('./agent-core.js');
const { nextAction } = require('./manual-core.js');
const statuses = new Set([
  'QUEUED',
  'READY_FOR_REVIEW',
  'NEEDS_ATTENTION',
  'HANDOFF_REQUIRED',
  'SUBMITTING',
  'UNCERTAIN',
  'VERIFIED_SUBMITTED',
  'USER_REPORTED',
  'CANCELLED',
]);
function summarizeAgentTasks(tasks = []) {
  const unique = new Map();
  for (const task of Array.isArray(tasks) ? tasks : []) {
    if (!task.key || !statuses.has(task.state)) continue;
    const existing = unique.get(task.key);
    if (existing?.state === 'VERIFIED_SUBMITTED') continue;
    if (
      existing &&
      task.state !== 'VERIFIED_SUBMITTED' &&
      new Date(existing.updatedAt) > new Date(task.updatedAt)
    )
      continue;
    const verified =
      task.state === 'VERIFIED_SUBMITTED' &&
      typeof task.receipt === 'string' &&
      task.receipt.length > 0;
    const state =
      task.state === 'VERIFIED_SUBMITTED' && !verified
        ? 'UNCERTAIN'
        : task.state;
    unique.set(task.key, {
      key: task.key,
      title: task.title,
      company: task.company,
      location: task.location,
      sourceName: task.sourceName,
      state,
      reason: task.reason,
      applicationUrl: safeUrl(task.applicationUrl),
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      attemptedAt: task.attemptedAt || null,
      submittedAt: verified ? task.submittedAt || task.updatedAt : null,
      reportedAt:
        state === 'USER_REPORTED' ? task.reportedAt || task.updatedAt : null,
      receipt: verified ? task.receipt : null,
      method: state === 'USER_REPORTED' ? 'MANUAL' : 'AGENT',
      manualStatus: state === 'USER_REPORTED' ? task.manualStatus || 'SUBMITTED' : null,
      appliedAt: state === 'USER_REPORTED' ? task.appliedAt || task.reportedAt || task.updatedAt : verified ? task.submittedAt || task.updatedAt : null,
      notes: state === 'USER_REPORTED' ? task.notes || '' : '',
      reportedReceipt: state === 'USER_REPORTED' ? task.reportedReceipt || task.receipt || null : null,
      nextAction: state === 'USER_REPORTED' ? task.nextAction || nextAction(task.manualStatus || 'SUBMITTED') : task.reason,
      history: state === 'USER_REPORTED' ? task.history || [{status:'SUBMITTED',at:task.reportedAt || task.updatedAt}] : [],

    });
  }
  const rows = [...unique.values()].sort(
    (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt),
  );
  const count = (state) => rows.filter((r) => r.state === state).length;
  return {
    rows,
    verified: count('VERIFIED_SUBMITTED'),
    reported: count('USER_REPORTED'),
    manual: rows.filter(r=>r.method==='MANUAL').length,
    agent: rows.filter(r=>r.method==='AGENT').length,
    uncertain: count('UNCERTAIN') + count('SUBMITTING'),
    pending: rows.filter((r) =>
      [
        'QUEUED',
        'READY_FOR_REVIEW',
        'NEEDS_ATTENTION',
        'HANDOFF_REQUIRED',
      ].includes(r.state),
    ).length,
    cancelled: count('CANCELLED'),
    attempted: rows.filter(
      (r) =>
        r.attemptedAt ||
        ['VERIFIED_SUBMITTED', 'UNCERTAIN', 'SUBMITTING'].includes(r.state),
    ).length,
  };
}
module.exports = { summarizeAgentTasks };
