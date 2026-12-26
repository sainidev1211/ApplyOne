import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveApiBase } from '../src/config/apiEndpoint.ts';
import { parseGoogleConfig } from '../src/config/googleAuth.ts';

const web = 'https://www.applyone.co.in';
const apex = 'https://applyone.co.in';
const local = 'http://localhost:3000';
const remote = 'https://verified-api.example.com';

test('production auth requires explicit verified HTTPS API; allows only approved ApplyOne Render host', () => {
  assert.equal(resolveApiBase(undefined, web), null);
  assert.equal(resolveApiBase(undefined, apex), null);
  assert.equal(resolveApiBase('', web), null);
  assert.equal(resolveApiBase('https://applyone-backend.onrender.com', web), 'https://applyone-backend.onrender.com/api/v1');
  assert.equal(resolveApiBase('https://applyone-backend.onrender.com/api/v1', web), 'https://applyone-backend.onrender.com/api/v1');
  assert.equal(resolveApiBase('https://applyone-backend.onrender.com/api', web), 'https://applyone-backend.onrender.com/api/v1');
  assert.equal(resolveApiBase('http://applyone-backend.onrender.com', web), null);
  assert.equal(resolveApiBase('https://other-app.onrender.com', web), null);
  assert.equal(resolveApiBase('https://onrender.com', web), null);
  assert.equal(resolveApiBase('http://localhost:3002', web), null);
  assert.equal(resolveApiBase('https://127.0.0.1:3002', web), null);
  assert.equal(resolveApiBase('http://unsafe.example', web), null);
  assert.equal(resolveApiBase(undefined, 'https://unconfigured-preview.vercel.app'), null);
  assert.equal(resolveApiBase(undefined, undefined), null);
});

test('explicit secure API origins normalize only once and preserve local development', () => {
  assert.equal(resolveApiBase(remote+'/api/v1/', web), remote + '/api/v1');
  assert.equal(resolveApiBase(remote+'/api', web), remote + '/api/v1');
  assert.equal(resolveApiBase(remote, web), remote + '/api/v1');
  assert.equal(resolveApiBase('https://staging.example', 'https://preview.example'), 'https://staging.example/api/v1');
  assert.equal(resolveApiBase(undefined, local), local + '/api/v1');
  assert.equal(resolveApiBase('http://localhost:3002/api/v1', local), 'http://localhost:3002/api/v1');
  assert.equal(resolveApiBase('https://username:password@example.test', web), null);
  assert.equal(resolveApiBase(remote+'?redirect=other', web), null);
  assert.equal(resolveApiBase('//bad.example', web), null);
});

test('only structurally valid enabled backend config can load Google Identity Services', () => {
  const clientId = 'synthetic-test-client.apps.googleusercontent.com';
  assert.deepEqual(parseGoogleConfig({enabled:true,clientId}), {enabled:true,clientId});
  assert.deepEqual(parseGoogleConfig({enabled:false,clientId:null}), {enabled:false,clientId:null});
  for(const invalid of [null, '<html>', {}, { enabled:true }, {enabled:true,clientId:'not-a-google-client'}, {enabled:'true',clientId}, {enabled:false,clientId}]) {
    assert.throws(() => parseGoogleConfig(invalid), /Invalid Google configuration/);
  }
});
