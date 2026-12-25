'use strict';
// Explicit operator invocation; validates names/shape only, never prints secret
// values or makes an external request. Does not claim provider authorization.
const fs=require('node:fs');
const path=require('node:path');
const {configured,settings}=require('../dist/src/operational-sheets/google-client.js');
const args=process.argv.slice(2);
if(args.length>1){console.error('Usage: node ops/check-production-config.cjs [absolute private env file]');process.exit(2);}
if(args.length===1){try{process.loadEnvFile(path.resolve(args[0]));}catch{console.error('Unable to load private environment file.');process.exit(2);}}
const issues=[],checks=[];
const check=(name,pass,detail)=>{checks.push({name,status:pass?'PASS':'BLOCKED',detail});if(!pass)issues.push(name);};
const url=(name,protocols)=>{try{const u=new URL(process.env[name]||'');return protocols.includes(u.protocol)&&!['localhost','127.0.0.1','::1'].includes(u.hostname);}catch{return false;}};
check('NODE_ENV',process.env.NODE_ENV==='production','Production process.');
check('DATABASE_URL',url('DATABASE_URL',['postgresql:','postgres:']),'Private durable PostgreSQL URL; connectivity must be tested separately.');
check('MONGODB_URI',url('MONGODB_URI',['mongodb:','mongodb+srv:']),'Private durable MongoDB URL; connectivity must be tested separately.');
check('JWT_SECRET',typeof process.env.JWT_SECRET==='string'&&process.env.JWT_SECRET.length>=32,'Strong unprinted server secret.');
check('FRONTEND_URL',url('FRONTEND_URL',['https:']),'Verified HTTPS frontend origin.');
check('BACKEND_PUBLIC_URL',url('BACKEND_PUBLIC_URL',['https:']),'Verified HTTPS backend origin.');
check('SAFE_INITIAL_MODE',process.env.AGENT_ALLOW_LIVE_SUBMISSIONS!=='true'&&process.env.AGENT_ALLOW_BACKGROUND_SUBMISSIONS!=='true','Both real employer submission gates off for staging.');
check('SHEETS_CONFIG',configured(settings(process.env)),'Dedicated private writer configured; ACL and actual write require separate test.');
check('EMPLOYER_AUTHORIZATION',false,'External employer credentials and permission must be verified by operator; no config shape proves authorization.');
check('PRODUCTION_PAYMENT',false,'Real captured billing, refunds and entitlements require separately authorized verification.');
check('BACKUPS_MONITORING',false,'Host-specific encrypted backup/restore and alerting must be verified.');
console.log(JSON.stringify({checkedAt:new Date().toISOString(),readyForLive:false,checks},null,2));
process.exitCode=issues.length?1:0;
