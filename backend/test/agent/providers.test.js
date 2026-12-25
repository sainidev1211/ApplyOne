'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const {
  sourceEndpoint,
  fetchBoard,
  normalize,
} = require('../../src/job-import/provider-core.js');
const gh = require('../../src/agent/greenhouse-submit.js');
const task = {
  title: 'Software Intern',
  sourceName: 'GREENHOUSE',
  applicationUrl: 'https://job-boards.greenhouse.io/company/jobs/123',
};
const candidate = {
  firstName: 'Sample',
  lastName: 'Candidate',
  email: 'sample@example.test',
  phone: '123',
  resumeBytes: Buffer.from('%PDF fake test'),
  mimeType: 'application/pdf',
  fileName: 'Resume.pdf',
};
const config = JSON.stringify({ company: 'test-only-fake-key' });
const json = (value) => ({
  ok: true,
  status: 200,
  json: async () => value,
  text: async () => JSON.stringify(value),
});
test('import endpoints reject arbitrary and private URLs', () => {
  assert.equal(
    sourceEndpoint('GREENHOUSE', 'https://job-boards.greenhouse.io/company'),
    'https://boards-api.greenhouse.io/v1/boards/company/jobs?content=true',
  );
  assert.equal(
    sourceEndpoint('LEVER', 'https://jobs.lever.co/company'),
    'https://api.lever.co/v0/postings/company?mode=json',
  );
  for (const url of [
    'http://jobs.lever.co/company',
    'https://jobs.lever.co.evil.test/company',
    'https://127.0.0.1/company',
    'https://user:pass@jobs.lever.co/company',
  ])
    assert.throws(() => sourceEndpoint('LEVER', url));
});
test('official board parser yields stable IDs and never makes up job count', async () => {
  const payload = {
    jobs: [
      {
        id: 123,
        title: 'Software Intern',
        location: { name: 'Remote India' },
        absolute_url: task.applicationUrl,
      },
    ],
  };
  const jobs = await fetchBoard(
    'GREENHOUSE',
    'https://job-boards.greenhouse.io/company',
    'company-id',
    async (url, opts) => {
      assert.equal(opts.redirect, 'error');
      assert.match(url, /^https:\/\/boards-api.greenhouse.io/);
      return json(payload);
    },
  );
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].employmentType, 'INTERNSHIP');
  assert.equal(
    jobs[0].id,
    normalize('GREENHOUSE', payload, 'company-id')[0].id,
  );
  assert.equal(normalize('GREENHOUSE', { jobs: [] }, 'company-id').length, 0);
});
test('authorized submission never sends without employer configuration', async () => {
  let calls = 0;
  const r = await gh.submit(task, candidate, {
    config: '{}',
    fetcher: async () => {
      calls++;
    },
  });
  assert.equal(calls, 0);
  assert.equal(r.state, 'HANDOFF_REQUIRED');
});
test('custom required questions and privacy consent cause handoff without POST', async () => {
  for (const extra of [
    { questions: [{ required: true, fields: [{ name: 'question_42' }] }] },
    { questions: [], data_compliance: [{ requires_consent: true }] },
  ]) {
    let calls = 0;
    const r = await gh.submit(task, candidate, {
      config,
      fetcher: async () => {
        calls++;
        return json({ id: 123, title: task.title, ...extra });
      },
    });
    assert.equal(calls, 1);
    assert.equal(r.state, 'HANDOFF_REQUIRED');
  }
});
test('authorized integration uses one POST and explicit provider receipt only', async () => {
  let calls = 0;
  const r = await gh.submit(task, candidate, {
    config,
    fetcher: async (url, opts) => {
      calls++;
      if (!opts.method)
        return json({
          id: 123,
          title: task.title,
          questions: [{ required: true, fields: [{ name: 'resume' }] }],
        });
      assert.equal(opts.method, 'POST');
      assert.match(opts.headers.Authorization, /^Basic /);
      assert.equal(opts.body.get('email'), candidate.email);
      return json({ id: 'approval-123' });
    },
  });
  assert.equal(calls, 2);
  assert.equal(r.state, 'VERIFIED_SUBMITTED');
  assert.equal(r.receipt, 'approval-123');
});
test('ambiguous POST is terminal, not automatically retried', async () => {
  let posts = 0;
  const r = await gh.submit(task, candidate, {
    config,
    fetcher: async (url, opts) => {
      if (!opts.method)
        return json({ id: 123, title: task.title, questions: [] });
      posts++;
      throw Error('disconnected');
    },
  });
  assert.equal(posts, 1);
  assert.equal(r.state, 'UNCERTAIN');
  const empty = await gh.submit(task, candidate, {
    config,
    fetcher: async (url, opts) =>
      !opts.method
        ? json({ id: 123, title: task.title, questions: [] })
        : json({}),
  });
  assert.equal(empty.state, 'UNCERTAIN');
});
