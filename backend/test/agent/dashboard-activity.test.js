'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const {
  summarizeAgentTasks,
} = require('../../src/agent/dashboard-activity.js');
test('dashboard counts deduplicated verified receipts separately from uncertain, self-reported and pending', () => {
  const item = {
    title: 'Software Intern',
    company: 'Example',
    applicationUrl: 'https://jobs.lever.co/example/1',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-02T00:00:00Z',
  };
  const out = summarizeAgentTasks([
    {
      ...item,
      key: '1',
      state: 'VERIFIED_SUBMITTED',
      receipt: '123',
      submittedAt: '2026-12-02T00:00:00Z',
    },
    { ...item, key: '1', state: 'VERIFIED_SUBMITTED', receipt: '123' },
    { ...item, key: '2', state: 'USER_REPORTED', receipt: 'reported' },
    { ...item, key: '3', state: 'UNCERTAIN' },
    { ...item, key: '4', state: 'READY_FOR_REVIEW' },
    { ...item, key: '5', state: 'VERIFIED_SUBMITTED' },
    {
      ...item,
      key: '6',
      state: 'HANDOFF_REQUIRED',
      applicationUrl: 'javascript:alert(1)',
    },
  ]);
  assert.equal(out.verified, 1);
  assert.equal(out.reported, 1);
  assert.equal(out.uncertain, 2);
  assert.equal(out.pending, 2);
  assert.equal(out.rows.length, 6);
  assert.equal(out.rows.find((r) => r.key === '2').receipt, null);
  assert.equal(out.rows.find((r) => r.key === '6').applicationUrl, null);
  assert.equal(
    out.rows.find((r) => r.key === '1').submittedAt,
    '2026-12-02T00:00:00Z',
  );
});
