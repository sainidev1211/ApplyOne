'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign } = require('node:crypto');
const { verifyGoogleIdToken, validateClaims, isConfiguredClientId } = require('../../src/auth/google-id-token.js');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({format:'jwk'}), kid:'local-controlled-fixture', alg:'RS256', use:'sig' };
const clientId = 'fixture-client.apps.googleusercontent.com';
const ts = 1800000000;
const base = {iss:'https://accounts.google.com', aud:clientId, sub:'fixture-stable-subject', email:'candidate.fixture@gmail.com', email_verified:true, iat:ts-10, exp:ts+600, name:'Synthetic Candidate'};
const encode = v => Buffer.from(JSON.stringify(v)).toString('base64url');
const token = (claims = base, header = {alg:'RS256',kid:jwk.kid}) => {
  const data = encode(header)+'.'+encode(claims);
  return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');
};
const options = {getKeys:async()=>[jwk],now:ts};
test('genuine signed fixture verifies fixed issuer, audience, expiry, verified email and stable subject', async()=>{
  const result = await verifyGoogleIdToken(token(),clientId,options);
  assert.equal(result.sub,base.sub);
  assert.equal(result.email,base.email);
  assert.equal(result.authoritativeEmail,true);
});
test('wrong audience, issuer, invalid expiry, missing subject, unverified email and wrong azp rejected', async()=>{
  for(const claims of [{aud:'other.apps.googleusercontent.com'},{iss:'https://attacker.test'},{exp:ts},{exp:'NaN'},{sub:''},{email_verified:false},{azp:'other.apps.googleusercontent.com'},{iat:ts+120}]) {
    await assert.rejects(verifyGoogleIdToken(token({...base,...claims}),clientId,options),/Invalid Google ID token claims/);
  }
});
test('forged signature, untrusted key source and unapproved algorithm fail',async()=>{
  const parts=token().split('.');
  parts[1]=encode({...base,sub:'attacker'});
  await assert.rejects(verifyGoogleIdToken(parts.join('.'),clientId,options),/Invalid Google signature/);
  await assert.rejects(verifyGoogleIdToken(token(base,{alg:'RS256',kid:jwk.kid,jku:'https://attacker.test'}),clientId,options),/Invalid signing header/);
  await assert.rejects(verifyGoogleIdToken(token(base,{alg:'none',kid:jwk.kid}),clientId,options),/Invalid signing header/);
  await assert.rejects(verifyGoogleIdToken(token(base,{alg:'RS256',kid:'unknown'}),clientId,options),/Unknown signing key/);
});
test('disabled configuration fails before key fetching; third-party address not authoritative', async()=>{
  let called=false;
  assert.equal(isConfiguredClientId(undefined),false);
  await assert.rejects(verifyGoogleIdToken(token(),'',{getKeys:async()=>{called=true;return [jwk];},now:ts}),/not configured/);
  assert.equal(called,false);
  assert.equal(validateClaims({...base,email:'fixture@example.test'},clientId,ts).authoritativeEmail,false);
  assert.equal(validateClaims({...base,email:'fixture@example.test',hd:'example.test'},clientId,ts).authoritativeEmail,true);
});
