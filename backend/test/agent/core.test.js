'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const core = require('../../src/agent/agent-core.js');
const settings = core.validateSettings({
  enabled: true,
  consent: true,
  roles: ['Software'],
  skills: ['JavaScript', 'React'],
  locations: ['India'],
  employmentTypes: ['INTERNSHIP'],
  remoteModes: ['REMOTE'],
  dailyLimit: 2,
});
const job = {
  id: 'j1',
  title: 'Software Engineering Intern',
  company: { name: 'Example' },
  location: 'India',
  status: 'ACTIVE',
  applyUrl:
    'https://job-boards.greenhouse.io/example/jobs/123?utm_source=campaign',
  sourceName: 'GREENHOUSE',
  employmentType: 'INTERNSHIP',
  remoteMode: 'REMOTE',
  skills: ['React', 'Python'],
  description:'Build with React and Python.',
};
test('requires explicit opt-in and bounded preferences', () => {
  assert.throws(() => core.validateSettings({ enabled: true }), /Confirm/);
  assert.throws(
    () => core.validateSettings({ ...settings, dailyLimit: 26 }),
    /limit/,
  );
  assert.equal(core.validateSettings({ enabled: false }).enabled, false);
});
test('matches only eligible active jobs, canonicalizes tracking URL and scores listed skills', () => {
  const m = core.matchJob(job, settings);
  assert.equal(m.score, 50);
  assert.deepEqual(m.matched, ['React']);
  assert.deepEqual(m.missing, ['Python']);
  assert.equal(
    m.applicationUrl,
    'https://job-boards.greenhouse.io/example/jobs/123',
  );
  for (const change of [
    { status: 'CLOSED' },
    { description: '' },
    { remoteMode: 'ONSITE' },
    { location: 'US' },
    { title: 'Sales intern' },
    { applyUrl: 'http://internal.local/' },
    { expiresAt: new Date(0) },
  ])
    assert.equal(core.matchJob({ ...job, ...change }, settings), null);
  assert.equal(
    m.key,
    core.matchJob({ ...job, applyUrl: m.applicationUrl }, settings).key,
  );
});
test('no fabricated profile information or submitted status during preparation', () => {
  const task = core.makeTask(core.matchJob(job, settings));
  assert.equal(
    core.prepareTask(task, { fullName: 'Test User' }).state,
    'NEEDS_ATTENTION',
  );
  const ready = core.prepareTask(task, {
    fullName: 'Test User',
    email: 'test@example.test',
    phone: '123',
    resumes: [{ id: 'r1', isDefault: true, status: 'ACTIVE' }],
  });
  assert.equal(ready.state, 'READY_FOR_REVIEW');
  assert.equal(ready.resumeId, 'r1');
  assert.throws(() => core.transition(ready, 'report', { receipt: 'x' }));
  const handoff = core.transition(ready, 'approve');
  assert.equal(handoff.state, 'HANDOFF_REQUIRED');
  assert.throws(() => core.transition(handoff, 'report', { receipt: '' }));
  assert.equal(
    core.transition(handoff, 'report', { receipt: 'Candidate reported 123' })
      .state,
    'USER_REPORTED',
  );
  assert.equal(core.transition(ready, 'cancel').state, 'CANCELLED');
});
test('retry is bounded, backoff increases, uncertain/verified submissions cannot be retried', () => {
  const task = core.makeTask(core.matchJob(job, settings), new Date(0));
  const one = core.retryTask(task, new Date(0)),
    two = core.retryTask(one, new Date(0)),
    three = core.retryTask(two, new Date(0));
  assert.ok(two.retryAt > one.retryAt);
  assert.equal(three.state, 'NEEDS_ATTENTION');
  for (const state of ['SUBMITTING', 'UNCERTAIN', 'VERIFIED_SUBMITTED'])
    assert.throws(() => core.transition({ ...task, state }, 'retry'));
});
