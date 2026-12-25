'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {plainDescription}=require('../../src/job-import/plain-description.js');
const {normaliseJobs}=require('../../src/job-import/provider-core.js');
test('nested entities resolve to readable paragraphs and lists',()=>{
  const s=plainDescription('&amp;lt;div class=&amp;quot;content-intro&amp;quot;&amp;gt;Welcome &amp;amp; learn.&amp;lt;/div&amp;gt;&lt;p&gt;About the role&lt;/p&gt;&lt;ul&gt;&lt;li&gt;React &amp; Node.js&lt;/li&gt;&lt;/ul&gt;');
  assert.match(s,/Welcome & learn\./); assert.match(s,/About the role/);assert.match(s,/React & Node.js/);assert.match(s,/\n/);assert.doesNotMatch(s,/&(?:amp|lt|gt|quot);|<div|content-intro/);
});
test('dangerous encoded or raw HTML is omitted; links retain useful text only',()=>{
  const s=plainDescription('&lt;script&gt;steal()&lt;/script&gt;<style>secret-css</style><p onclick="steal()">Role <a href="javascript:steal()">Apply info</a><img src=x onerror=steal()></p><iframe src=x>hidden</iframe>');
  assert.match(s,/Role Apply info/);assert.doesNotMatch(s,/steal|secret-css|javascript:|iframe|hidden|<img/);
});
test('ordinary prose, numbers and escaped ampersands preserved and size bounded',()=>{
  assert.equal(plainDescription('R&amp;D: C++ and x < 3; £20 &euro;30.'),'R&D: C++ and x < 3; £20 €30.');
  assert.ok(plainDescription('a'.repeat(200000)).length<=50000);
  assert.equal(plainDescription(null),'');
});
test('malformed input and numeric escaped tags remain harmless plain text',()=>{
  const s=plainDescription('&#60;div&#62;Hello &amp; world<p>Incomplete<b> text\n\n\nEnd');
  assert.match(s,/Hello & world/);assert.match(s,/Incomplete/);assert.doesNotMatch(s,/<div|<p>|<b>|&#60;/);
});
test('deep or very wide HTML is bounded and does not recurse dangerously',()=>{
  const nested='<div>'.repeat(4000)+'deep'+'</div>'.repeat(4000);
  const wide='<p>item</p>'.repeat(15000);
  assert.ok(plainDescription(nested).length<=50000);
  assert.ok(plainDescription(wide).length<=50000);
});
