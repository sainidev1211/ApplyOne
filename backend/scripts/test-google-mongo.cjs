'use strict';
// Explicit controlled cryptographic fixture, real isolated local Mongo; never live Google login.
// No fixture data or credentials are written to the platform runtime DB.
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const {generateKeyPairSync,sign,randomUUID,randomBytes}=require('node:crypto');
const {JwtService}=require('@nestjs/jwt');
const {ConfigService}=require('@nestjs/config');
const {AuthService}=require('../dist/src/auth/auth.service.js');
const {User,UserSchema}=require('../dist/src/users/schemas/user.schema.js');
const url='mongodb://127.0.0.1:27018/applyone_google_isolation_test';
const client='controlled-only.apps.googleusercontent.com',sessionKey=randomBytes(32).toString('hex');
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'controlled-mongo-fixture',alg:'RS256',use:'sig'};
const origFetch=global.fetch;
global.fetch=async(target)=>{
  assert.equal(String(target),'https://www.googleapis.com/oauth2/v3/certs');
  return new Response(JSON.stringify({keys:[jwk]}),{headers:{'content-type':'application/json','cache-control':'max-age=300'}});
};
const id=randomUUID(),email='controlled-google-'+id+'@example.test',now=Math.floor(Date.now()/1000);
const base={iss:'https://accounts.google.com',aud:client,sub:id,email,email_verified:true,hd:'example.test',iat:now-2,exp:now+600,name:'Controlled local fixture'};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const makeToken=(fields={})=>{const data=encode({alg:'RS256',kid:jwk.kid})+'.'+encode({...base,...fields});return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');};
const config=new ConfigService({GOOGLE_CLIENT_ID:client,LOCAL_ONLY:'true',LOCAL_GOOGLE_ENABLED:'true',JWT_SECRET:sessionKey});
function makeService(c){const model=c.model(User.name,UserSchema);return {model,auth:new AuthService(new JwtService(),config,{},model)};}
(async()=>{
 let conn=await mongoose.createConnection(url).asPromise();
 try{
  let {model,auth}=makeService(conn);await model.init();await auth.onModuleInit();
  const first=await auth.googleAuth(makeToken());assert.equal(first.user.role,'USER');assert.equal(first.needsProfileCompletion,true);assert.equal(first.user.email,email);
  const created=await model.findById(email).lean();assert.equal(created.googleId,id);assert.equal(created.authProvider,'GOOGLE');assert.equal(created.isVerified,true);
  await conn.close();conn=await mongoose.createConnection(url).asPromise();({model,auth}=makeService(conn));
  const second=await auth.googleAuth(makeToken());assert.equal(second.user.id,first.user.id);assert.notEqual(second.accessToken,first.accessToken);assert.equal(await model.countDocuments({googleId:id}),1);
  await assert.rejects(auth.googleAuth(makeToken({aud:'other.apps.googleusercontent.com'})),e=>e.getStatus()===401);
  await assert.rejects(auth.googleAuth(makeToken({email_verified:false})),e=>e.getStatus()===401);
  await assert.rejects(auth.googleAuth(makeToken({email:'changed-'+id+'@example.test'})),e=>e.getStatus()===401);
  const passwordEmail='controlled-password-'+id+'@example.test';
  await model.create({_id:passwordEmail,email:passwordEmail,fullName:'Password fixture',role:'USER',authProvider:'PASSWORD',accountType:'STUDENT',isActive:true});
  await assert.rejects(auth.googleAuth(makeToken({sub:'other-'+id,email:passwordEmail})),e=>e.getStatus()===409);
  const adminEmail='controlled-admin-'+id+'@example.test';
  await model.create({_id:adminEmail,email:adminEmail,fullName:'Admin fixture',role:'ADMIN',googleId:'admin-'+id,authProvider:'GOOGLE',accountType:'STUDENT',isActive:true});
  await assert.rejects(auth.googleAuth(makeToken({sub:'admin-'+id,email:adminEmail})),e=>e.getStatus()===401);
  assert.equal(await model.countDocuments({googleId:id}),1);
  console.log('PASS signed controlled OAuth fixture + actual isolated Mongo: verified signature/claims, create Google candidate, durable same-account retrieval after reconnect, no duplicate, reject wrong claims, email change, existing password-account takeover and admin login. No external Google call or runtime user records.');
 }finally{await conn.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>{global.fetch=origFetch;});
