'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {currentOfficialListing}=require('../../src/job-import/current-listing.js');
const {sourceDescription,normalize}=require('../../src/job-import/provider-core.js');
const id='12345678-1234-4321-8321-123456789abc', companyId='company', sourceId='source';
const job={id,title:'Engineer',company:{name:'Employer'},companyId,importSourceId:sourceId,sourceName:'LEVER',applyUrl:'https://jobs.lever.co/example/123/apply',description:'&lt;p&gt;Genuine requirements: React.&lt;/p&gt;',employmentType:'INTERNSHIP',remoteMode:'REMOTE'};
const source={boardUrl:'https://jobs.lever.co/example',lastSuccessAt:new Date()};
function db(row=job,board=source){return {job:{findFirst:async args=>{assert.equal(args.where.status,'ACTIVE');assert.deepEqual(args.where.sourceName.in,['GREENHOUSE','LEVER']);return row;}},jobImportSource:{findFirst:async args=>{assert.equal(args.where.companyId,companyId);assert.equal(args.where.provider,'LEVER');assert.ok(args.where.lastSuccessAt.gt instanceof Date);return board;}}};}
test('detail reads only current source-bound listing and actual plain text',async()=>{
 const r=await currentOfficialListing(db(),id);assert.equal(r.description,'Genuine requirements: React.');assert.equal(r.descriptionAvailable,true);assert.equal(r.sourceName,'LEVER');assert.equal('companyId' in r,false);
});
test('missing descriptions stay missing; missing/stale/unrelated board rejected',async()=>{
 const r=await currentOfficialListing(db({...job,description:''}),id);assert.equal(r.description,null);assert.equal(r.descriptionAvailable,false);
 assert.equal(await currentOfficialListing(db(job,null),id),null);
 assert.equal(await currentOfficialListing(db({...job,applyUrl:'https://jobs.lever.co/other/123/apply'}),id),null);
 assert.equal(await currentOfficialListing(db(), 'bad-id'),null);
});
test('provider content is not invented and Lever employer list sections preserved',()=>{
 const actual=sourceDescription('LEVER',{descriptionPlain:'Actual job intro',lists:[{text:'Responsibilities',content:'<li>Build React</li><li>Write tests</li>'}],additionalPlain:'Actual benefits'});
 assert.match(actual,/Actual job intro/);assert.match(actual,/Responsibilities/);assert.match(actual,/Build React/);assert.match(actual,/Actual benefits/);
 assert.equal(sourceDescription('LEVER',{}),'');assert.equal(sourceDescription('GREENHOUSE',{content:{unexpected:'not a JD'}}),'');
 const result=normalize('GREENHOUSE',{jobs:[{id:1,title:'Intern',absolute_url:'https://job-boards.greenhouse.io/example/jobs/1'}]},'company','https://job-boards.greenhouse.io/example');
 assert.equal(result[0].description,'');assert.deepEqual(result[0].skills,[]);
});

test('same generic text used for unrelated employer roles is withheld; genuine same-title variants retained',()=>{
 const {suppressAmbiguousDescriptions}=require('../../src/job-import/provider-core.js');
 const rows=[{title:'Marketing Manager',description:'Our company is great.',skills:['React']},{title:'Security Engineer',description:'Our company is great.',skills:['React']},{title:'Engineer Intern',description:'Build Python services.',skills:['Python']},{title:'Engineer  Intern',description:'Build Python services.',skills:['Python']}];
 const output=suppressAmbiguousDescriptions(rows);
 assert.equal(output[0].description,'');assert.equal(output[1].description,'');assert.deepEqual(output[0].skills,[]);assert.equal(output[2].description,'Build Python services.');assert.equal(output[3].description,'Build Python services.');
});
