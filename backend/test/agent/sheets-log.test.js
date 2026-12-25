'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { logRows,logDigest,cellRows,configured,writeLog,MIME,ROW_LIMIT } = require('../../src/drive-archive/sheets-log.js');
const { DriveClient,configured: driveConfigured } = require('../../src/drive-archive/drive-client.js');
const key = 'synthetic-record', folder = 'syntheticFolder123', sheet = 'syntheticSheet123';
const conf = {folderId:'syntheticRoot123',owner:'owner@example.test',adminLogin:'admin@example.test',clientId:'fixture',clientSecret:'fixture',refreshToken:'fixture',sheetsEnabled:true};
const file = {id:sheet,mimeType:MIME,appProperties:{archiveRecord:key,kind:'sheet'}};
const t = {key:'task-one',title:'=IMPORTXML("fixture")',company:'Synthetic Corp',state:'VERIFIED_SUBMITTED',receipt:'synthetic-private-receipt',updatedAt:'2026-12-24',submittedAt:'2026-12-24',reason:'PRIVATE',email:'private@example.test'};
test('disabled by default; only complete existing private owner credentials and explicit Sheets flag enable',()=>{
  assert.equal(configured({}, driveConfigured),false);
  assert.equal(configured({...conf,sheetsEnabled:false},driveConfigured),false);
  assert.equal(configured(conf,driveConfigured),true);
});
test('export allowlists and dedupes canonical real statuses, no credentials or formula execution',()=>{
  const rows = logRows([t,{...t,state:'READY_FOR_REVIEW'}, {...t,key:'other',receipt:null}, {...t,key:'fixture',sourceName:'CONTROLLED LOCAL TEST FIXTURE'}]);
  assert.equal(rows.length,3);
  const out=JSON.stringify(rows);
  assert(!out.includes('private-receipt'));assert(!out.includes('PRIVATE'));assert(!out.includes('private@'));assert(!out.includes('fixture\",'));
  assert(rows.some(r=>r[3]==='UNCERTAIN'));
  const typed=cellRows(rows); assert(typed[1].values.some(v=>v.userEnteredValue.stringValue.startsWith('=')));
  assert(!JSON.stringify(typed).includes('formulaValue'));
  assert.equal(logDigest(rows),logDigest(logRows([t,{...t,state:'READY_FOR_REVIEW'}, {...t,key:'other',receipt:null}, {...t,key:'fixture',sourceName:'CONTROLLED LOCAL TEST FIXTURE'}])));
});
test('sheet update is bounded, idempotent, fixed owner-folder, and clears trailing cells', async()=>{
  const updates=[];
  const client={ensureSpreadsheet:async (p,k)=>{assert.equal(p,folder);assert.equal(k,key);return sheet;},
    verifiedChild:async (id,p)=>{assert.equal(id,sheet);assert.equal(p,folder);return file;},
    request:async (url,opt)=>{assert(url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/'+sheet));
      if(opt) updates.push(JSON.parse(opt.body));
      return {json:async()=>({sheets:[{properties:{sheetId:0,gridProperties:{rowCount:1000,columnCount:26}}}]})};}};
  const rows=logRows([t]);
  assert.equal(await writeLog(client,folder,key,rows,async()=>true),sheet);
  await writeLog(client,folder,key,rows,async()=>true);
  assert.deepEqual(updates[0],updates[1]);
  const update=updates[0].requests[0].updateCells;
  assert.equal(update.range.endRowIndex,ROW_LIMIT+1);assert.equal(update.rows.length,2);
  assert.equal(update.fields,'userEnteredValue');
});
test('no network on withdrawn consent, no writes on mismatched sheet ownership/tenant tag', async()=>{
  await assert.equal(await writeLog({ensureSpreadsheet:()=>{throw Error('unexpected')}},folder,key,[],async()=>false),null);
  const client={ensureSpreadsheet:async()=>sheet,verifiedChild:async()=>({...file,appProperties:{archiveRecord:'different-tenant',kind:'sheet'}}),request:()=>{throw Error('unexpected network')}};
  await assert.rejects(writeLog(client,folder,key,[],async()=>true),/not the designated/);
});
test('Drive request fails before fetching Sheets when disabled and rejects non-Google targets',async()=>{
  const c=new DriveClient({...conf,sheetsEnabled:false},()=>{throw Error('unexpected network')});
  await assert.rejects(c.request('https://sheets.googleapis.com/v4/spreadsheets/synthetic123'),/Invalid Drive request/);
  await assert.rejects(c.request('https://sheets.googleapis.com.evil.invalid/v4/spreadsheets/synthetic123'),/Invalid Drive request/);
});
test('dedicated private workbook creation verifies parent, ACL and app record and performs no duplicate create',async()=>{
  const owned = {owners:[{emailAddress:conf.owner}],permissions:[{type:'user',role:'owner',emailAddress:conf.owner}],trashed:false};
  const f={...owned,id:folder,mimeType:'application/vnd.google-apps.folder',parents:[conf.folderId],appProperties:{archiveRecord:key,kind:'folder'}};
  let creates=0, exists=false;
  const c=new DriveClient(conf,async(url,opt)=>{
    if(url.includes('oauth2'))return {ok:true,json:async()=>({access_token:'fake',expires_in:3600})};
    if(url.includes('/files/'+folder+'?'))return {ok:true,json:async()=>f};
    if(url.includes('/files/'+sheet+'?'))return {ok:true,json:async()=>({...owned,...file,parents:[folder]})};
    if(url.includes('/files?') && opt.method==='POST'){creates++;exists=true;const body=JSON.parse(opt.body);assert.deepEqual(body.parents,[folder]);assert.deepEqual(body.appProperties,{archiveRecord:key,kind:'sheet'});return {ok:true,json:async()=>({id:sheet})}};
    return {ok:true,json:async()=>({files:exists?[{...owned,...file,parents:[folder]}]:[]})};
  });
  assert.equal(await c.ensureSpreadsheet(folder,key),sheet);
  assert.equal(await c.ensureSpreadsheet(folder,key),sheet);
  assert.equal(creates,1);
});
test('withdrawal cleanup can remove only tagged private workbook even when Sheets feature disabled', async () => {
  const calls=[];
  const owned={owners:[{emailAddress:conf.owner}],permissions:[{type:'user',role:'owner',emailAddress:conf.owner}],parents:[folder],trashed:false};
  const c=new DriveClient({...conf,sheetsEnabled:false},async(url,opt)=>{
    calls.push({url,method:opt.method});
    if(url.includes('oauth2'))return {ok:true,json:async()=>({access_token:'fake',expires_in:3600})};
    if(opt.method==='DELETE')return {ok:true};
    return {ok:true,json:async()=>({files:[{...owned,...file}]})};
  });
  await c.removeKnown(folder,key,'sheet');
  assert.equal(calls.filter(x=>x.method==='DELETE').length,1);
  assert(calls.find(x=>x.method==='DELETE').url.endsWith('/files/'+sheet));
  const bad=new DriveClient(conf,async(url,opt)=>{
    if(url.includes('oauth2'))return {ok:true,json:async()=>({access_token:'fake',expires_in:3600})};
    if(opt.method==='DELETE')throw Error('unsafe delete called');
    return {ok:true,json:async()=>({files:[{...owned,...file,appProperties:{archiveRecord:'another-record',kind:'sheet'}}]})};
  });
  await assert.rejects(bad.removeKnown(folder,key,'sheet'),/Refusing to remove/);
});

test('manual progress exports method and report dates without private notes or receipt',()=>{const rows=logRows([{...t,key:'manual',state:'USER_REPORTED',method:'MANUAL',manualStatus:'INTERVIEW',appliedAt:'2026-12-23',reportedAt:'2026-12-24',notes:'private-note',reportedReceipt:'private-reference'}]);assert.equal(rows[1][3],'USER_REPORTED');assert.equal(rows[1][9],'MANUAL');assert.equal(rows[1][10],'INTERVIEW');assert.match(rows[1][11],/^2026-12-23/);assert(!JSON.stringify(rows).includes('private-note'));assert(!JSON.stringify(rows).includes('private-reference'));});
