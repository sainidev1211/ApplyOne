'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{generateKeyPairSync}=require('node:crypto');
const {HEADERS,TABLES,header,project}=require('../../src/operational-sheets/projection.js');
const {settings,configured,assertACL,assertTabs,batchRequests,OperationalGoogleClient}=require('../../src/operational-sheets/google-client.js');
const now=new Date('2026-12-24T10:30:00.000Z');
const url='https://job-boards.greenhouse.io/test/jobs/123';
const job={id:'job1',companyId:'cid1',company:{name:'Example Company'},title:'Software Intern',description:'=HYPERLINK("example")',applyUrl:url,sourceName:'GREENHOUSE',skills:['JavaScript'],employmentType:'INTERNSHIP',location:'India',createdAt:now,expiresAt:new Date('2026-12-25')};
const e=(id,state,consent=true)=>({id,consent,profile:{isActive:true,role:'USER',fullName:'Candidate '+id,email:id+'@example.test',passwordHash:'PRIVATE_PASSWORD',phone:'PRIVATE_PHONE'},account:{settings:{enabled:true,consent:true,roles:['Developer'],skills:['JavaScript']},tasks:[{key:'same-job',jobId:'job1',reservationId:'r1',company:'Example Company',applicationUrl:url,title:'Software Intern',state:'VERIFIED_SUBMITTED',updatedAt:now,resumeUrl:'PRIVATE_RESUME',draft:{password:'SECRETX'}}]},ledger:{timezone:'Asia/Kolkata',reservations:[{reservationId:'r1',jobId:'job1',companyId:'cid1',state,dispatchedAt:now,verifiedAt:now,receipt:'reference_42',updatedAt:now}]},access:{allowed:true,planSlug:'professional',limits:{dailyMatches:10,monthlyApplications:60},dailySubmitLimit:5}});
test('exact schema, tenant-scoped IDs, ledger-only verified status, consent revocation and no sensitive fields',()=>{
 const out=project([e('u1','VERIFIED_SUBMITTED'),e('u2','UNCERTAIN'),e('u3','VERIFIED_SUBMITTED',false)], [job],now);
 assert.deepEqual(Object.keys(out.rows),TABLES);
 for(const n of TABLES)assert.deepEqual(out.rows[n][0],HEADERS[n].split(','));
 assert.equal(out.rows.USERS.length,3);const rows=out.rows.JOB_APPLICATIONS;
 assert.equal(rows.length,3);assert.equal(rows[1][0],'u1:same-job');assert.equal(rows[2][0],'u2:same-job');
 assert.equal(rows[1][11],'SUBMITTED');assert.equal(rows[1][13],'reference_42');assert.equal(rows[2][11],'VERIFICATION_REQUIRED');assert.equal(rows[2][13],'');
 assert.equal(out.rows.DAILY_REPORTS[1][5],1);assert.equal(out.rows.DAILY_REPORTS[2][5],0);assert.equal(out.rows.DAILY_REPORTS[1][9],59);
 const all=JSON.stringify(out);for(const secret of ['PRIVATE_PASSWORD','PRIVATE_PHONE','PRIVATE_RESUME','SECRETX','u3@'])assert.ok(!all.includes(secret));
 const reversed=project([e('u2','UNCERTAIN'),e('u1','VERIFIED_SUBMITTED')],[job],now);
 assert.equal(out.digest,reversed.digest);
});
const pair=generateKeyPairSync('rsa',{modulusLength:2048});
const conf={enabled:true,spreadsheetId:'fake-fixture-id',owner:'owner@example.test',account:'writer@test-project.iam.gserviceaccount.com',privateKey:pair.privateKey.export({format:'pem',type:'pkcs8'})};
const file={id:conf.spreadsheetId,mimeType:'application/vnd.google-apps.spreadsheet',owners:[{emailAddress:conf.owner}],trashed:false};
const permissions={permissions:[{type:'user',role:'owner',emailAddress:conf.owner},{type:'user',role:'writer',emailAddress:conf.account}]};
const tabs=TABLES.map((n,i)=>({sheetId:i,title:n,sheetType:'GRID',gridProperties:{rowCount:100,columnCount:25}}));
const headers={valueRanges:TABLES.map(n=>({values:[header(n)]}))};
test('disabled by default, ACL rejects collaborators and sheet schema rejects tampering',()=>{
 assert.equal(configured(settings({})),false);assert.equal(configured(conf),true);
 assert.doesNotThrow(()=>assertACL(file,permissions,conf));
 assert.throws(()=>assertACL(file,{permissions:[...permissions.permissions,{type:'anyone',role:'reader'}]},conf),/ACL/);
 assert.throws(()=>assertACL({...file,driveId:'shared'},permissions,conf),/owner/);
 assert.throws(()=>assertACL(file,{...permissions,nextPageToken:'page'},conf),/ACL/);
 assert.doesNotThrow(()=>assertTabs({sheets:tabs.map(properties=>({properties}))},headers));
 assert.throws(()=>assertTabs({sheets:tabs.map(properties=>({properties}))},{valueRanges:[...headers.valueRanges.slice(0,5),{values:[['bad']]}]}),/schema/);
});
test('literal string cells, stale row clearing, no formulaValue, no credentials in batch',()=>{
 const requests=batchRequests(tabs,project([e('u1','VERIFIED_SUBMITTED')],[job],now));
 assert.equal(requests.length,6);
 const disc=requests[2].updateCells;
 assert.equal(disc.range.endRowIndex,100);
 assert.equal(disc.rows[1].values[4].userEnteredValue.stringValue,job.description);
 assert.equal(disc.rows[1].values[4].userEnteredValue.formulaValue,undefined);
 assert.equal(disc.fields,'userEnteredValue');
 assert.ok(!JSON.stringify(requests).includes('PRIVATE_PASSWORD'));
});
test('controlled fake API only: token, ACL, headers then one atomic write; revocation blocks write',async()=>{
 const calls=[];
 const response=data=>({ok:true,status:200,json:async()=>data});
 const fetcher=async (url,options)=>{calls.push({url,options});
  if(url==='https://oauth2.googleapis.com/token'){
   const assertion=options.body.get('assertion').split('.');
   const body=JSON.parse(Buffer.from(assertion[1],'base64url').toString());
   assert.equal(body.iss,conf.account);assert.equal(body.exp-body.iat,3600);assert.equal(body.aud,url);
   return response({access_token:'FAKE_ACCESS',expires_in:3600});
  }
  assert.equal(options.headers.Authorization,'Bearer FAKE_ACCESS');assert.equal(options.redirect,'error');
  if(url.includes('/permissions?'))return response(permissions);
  if(url.includes('/drive/v3/files/'))return response(file);
  if(url.includes('/values:batchGet'))return response(headers);
  if(url.includes(':batchUpdate'))return response({replies:[]});
  if(url.includes('?fields=sheets'))return response({sheets:tabs.map(properties=>({properties}))});
  throw Error('Unexpected fake endpoint');
 };
 const client=new OperationalGoogleClient(conf,fetcher),out=project([e('u1','VERIFIED_SUBMITTED')],[job],now);
 await assert.rejects(()=>client.replace(out,async()=>false),/Consent/);
 assert.equal(calls.filter(c=>c.url.includes(':batchUpdate')).length,0);
 await client.replace(out,async()=>true);
 assert.equal(calls.filter(c=>c.url.includes(':batchUpdate')).length,1);
 const body=JSON.parse(calls.find(c=>c.url.includes(':batchUpdate')).options.body);
 assert.equal(body.requests.length,6);assert.ok(!JSON.stringify(body).includes('FAKE_ACCESS'));
});
test('RBAC protected controller; rejects non-explicit consent',async()=>{
 const {OperationalSheetsService,OperationalSheetsController}=require('../../dist/src/operational-sheets/operational-sheets.module.js');
 const svc=new OperationalSheetsService({collection:()=>({})},{});
 const ctl=new OperationalSheetsController(svc);
 assert.throws(()=>ctl.status({user:{role:'USER',id:'u1'}}),/administrator/);
 assert.throws(()=>ctl.own({user:{role:'ADMIN',id:'a'}}),/Candidate/);
 await assert.rejects(()=>svc.consent('u1',{enabled:true}),/consent/);
});
test('ACL changed during metadata fetch blocks the final update',async()=>{
 let aclReads=0,writes=0;
 const response=data=>({ok:true,status:200,json:async()=>data});
 const fetcher=async(url)=>{
  if(url==='https://oauth2.googleapis.com/token')return response({access_token:'FAKE_ACCESS',expires_in:3600});
  if(url.includes('/permissions?')){aclReads++;return response(aclReads===1?permissions:{permissions:[...permissions.permissions,{type:'anyone',role:'reader'}]});}
  if(url.includes('/drive/v3/files/'))return response(file);
  if(url.includes('/values:batchGet'))return response(headers);
  if(url.includes('?fields=sheets'))return response({sheets:tabs.map(properties=>({properties}))});
  if(url.includes(':batchUpdate')){writes++;return response({replies:[]});}
  throw Error('Unexpected controlled endpoint');
 };
 const client=new OperationalGoogleClient(conf,fetcher);
 await assert.rejects(()=>client.replace(project([e('u1','VERIFIED_SUBMITTED')],[job],now),async()=>true),/ACL/);
 assert.equal(aclReads,2);assert.equal(writes,0);
});
