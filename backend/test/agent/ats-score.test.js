'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateResume, tokens } = require('../../src/ats/ats-score.js');
const resume = 'Skills\nPython, React.js, Node.js, C++, PostgreSQL\nExperience\nBuilt features for 200 users and improved latency 20%.\nEducation\nBSc Computer Science\nContact me@example.test +91 1234567890';
test('ATS uses real normalized JD keyword coverage, deterministically, not an invented ranking', () => {
  const jd = 'Required Python, ReactJS, NodeJS, C++, Postgres.';
  const a = evaluateResume(resume, jd);
  assert.deepEqual(a, evaluateResume(resume, jd));
  assert.equal(a.jdMatchScore, 100);
  assert.equal(a.matchedTermCount, a.targetTermCount);
  assert.equal(a.missingSkills.length,0);
  assert.equal(a.atsScore, Math.round(0.6*a.jdMatchScore+0.15*a.formattingScore+0.1*a.contactScore+0.15*a.impactScore));
});
test('exact tokens do not credit Java for JavaScript; no unsupported skills or fabricated evidence', () => {
  const a = evaluateResume('Skills\nJavaScript. I studied computing and created a project.', 'Java, Kubernetes, Docker');
  assert.equal(a.jdMatchScore,0);
  assert.deepEqual(a.matchedKeywords,[]);
  assert.deepEqual(new Set(a.missingSkills),new Set(['java','kubernetes','docker']));
  assert.ok(a.weaknesses.some(s=>s.includes('does not establish')));
  assert.equal(a.contactScore,0);
});
test('no JD or only stop words means no target score; general scoring uses explicit formula',()=>{
  for (const jd of ['', 'the and for the role']) {
    const a = evaluateResume(resume, jd);
    assert.equal(a.jdMatchScore,null);
    assert.equal(a.keywordScore,null);
    assert.equal(a.atsScore, Math.round(.45*a.formattingScore+.25*a.contactScore+.3*a.impactScore));
    assert.ok(a.scoreReason.some(s=>s.includes('not employer ATS')));
  }
});
test('unknown target terms are counted without inferring user qualifications; URI and contact identifiers are stripped',()=>{
  const a=evaluateResume('Skills\nPython and JavaScript\nmyname@example.test https://example.test/private','Python Rust Writing myname@example.test https://example.test/private');
  assert.equal(a.matchedTermCount,1);
  assert.ok(a.missingSkills.includes('rust'));
  assert.ok(!a.missingSkills.includes('example.test'));
  assert.ok(!tokens('myname@example.test https://example.test/private').includes('myname'));
});
test('score bounded; repeated keyword stuffing does not amplify term weight across resume',()=>{
  const a=evaluateResume('Python '.repeat(1000),'Python Python Java');
  const b=evaluateResume('Python','Python Python Java');
  assert.equal(a.jdMatchScore,b.jdMatchScore);
  assert.ok(a.atsScore>=0&&a.atsScore<=100);
});
