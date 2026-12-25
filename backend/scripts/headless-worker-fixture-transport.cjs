'use strict';
// TEST ONLY: refuses every context except the dedicated synthetic DB and
// exact loopback fixture receiver. Production worker has no URL override.
const port=Number(process.env.HEADLESS_TEST_RECEIVER_PORT);
if(process.env.APPLYONE_CONTROLLED_WORKFLOW_TEST!=='true'||!/^mongodb:\/\/127\.0\.0\.1:27018\/headless_fixture_[a-f0-9]+$/.test(process.env.MONGODB_URI||'')||!Number.isInteger(port)||port<1024||port>65535)throw Error('Dedicated headless fixture required.');
const gh=require('../dist/src/agent/greenhouse-submit.js'),original=gh.submit;
const boards=JSON.stringify({headless_controlled_a:'fixture-only-key',headless_controlled_b:'fixture-only-key'});
gh.submit=(task,candidate,options)=>original(task,candidate,{...options,config:boards,fetcher:(url,opts)=>{
 const u=new URL(url);
 if(u.origin!=='https://boards-api.greenhouse.io'||!/^\/v1\/boards\/headless_controlled_[ab]\/jobs\/(201|202|203)$/.test(u.pathname)||!/^headless-fixture-[123]@example\.test$/.test(candidate.email))throw Error('Nonfixture transport blocked.');
 return fetch('http://127.0.0.1:'+port+'/jobs/'+u.pathname.split('/').at(-1),{...opts,signal:AbortSignal.timeout(opts.method==='POST'&&candidate.email==='headless-fixture-2@example.test'&&u.pathname.endsWith('/203')?150:4000)});
}});
