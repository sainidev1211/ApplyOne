'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {roleDescriptions}=require('../../src/job-import/role-description.js');
const {normalize,sourceDescription}=require('../../src/job-import/provider-core.js');
const intro=['WHO ARE WE?', 'We are a growing employer, with a diverse team across multiple markets and eight offices. Our mission is to help customers make informed decisions about information and technology.', 'Our Product Suite:', '• A powerful product that monitors software systems and helps our customers.', ...Array.from({length:16},(_,i)=>`• ${2000+i}: Announced our new company milestone and investment.`)].join('\n\n');
function listing(i,title,description){return {id:i,title,content:description,absolute_url:`https://job-boards.greenhouse.io/example/jobs/${i}`};}
test('exact recurring long prefix is removed ahead of nonstandard heading and unique role lead, including company skill words',()=>{
 const input=[listing(1,'Sales Director',intro+'\n\nAcme is hiring a remote Sales Director.\n\nRole Overview\n\nYou will lead partner relationships.'),listing(2,'Engineer',intro+'\n\nCustomer-Centric Product Support\n\n• Build Python services for customers.'),listing(3,'Designer',intro+'\n\nAbout the Role\n\nDevelop design systems in Figma.')];
 const rows=normalize('GREENHOUSE',{jobs:input},'company','https://job-boards.greenhouse.io/example');
 assert.match(rows[0].description,/^Acme is hiring a remote Sales Director/);assert.match(rows[1].description,/^Customer-Centric Product Support/);assert.match(rows[2].description,/^About the Role/);
 assert.ok(rows.every(x=>!x.description.includes('company milestone')&&!x.description.includes('Product Suite')));
 assert.deepEqual(rows[1].skills,['Python']);assert.deepEqual(rows[2].skills,['Figma']);
 assert.match(sourceDescription('GREENHOUSE',input[0]),/WHO ARE WE/);
});
test('explicit role and requirements survive, generic-only description is unavailable',()=>{
 const [role,generic]=roleDescriptions([{title:'Engineer',description:'About our company\n\nWe make the very best computing products.\n\nAbout the Role\n\nBuild web services.\n\nRequirements\n\nPython and React.\n\nOur Values\n\nWe love fun and snacks.'},{title:'Unknown',description:'About us\n\nWe build software and support customers.\n\nOur Mission\n\nImprove quality.'}]);
 assert.equal(role,'About the Role\n\nBuild web services.\n\nRequirements\n\nPython and React.');assert.equal(generic,'');
});
test('do not remove common role requirements, concrete conditions, pay or plain source',()=>{
 const shared='Required qualifications\n\nPython and JavaScript, bachelor degree.\n\nBenefits of joining Acme\n\nStipend: ₹25000 per month. Candidates must be available during rotating shifts.';
 const input=['Engineer','Developer','Associate'].map((title,i)=>listing(i+1,title,shared));
 const rows=normalize('GREENHOUSE',{jobs:input},'company','https://job-boards.greenhouse.io/example');
 for(const row of rows){assert.equal(row.description,shared);assert.deepEqual(row.skills,['Python','JavaScript']);}
 const unique='Build React interfaces and create testing plans.\n\nPosition includes flexible hours.';
 assert.equal(roleDescriptions([{title:'Software Intern',description:unique}])[0],unique);
});
test('two similar titles do not meet cross-post prefix threshold or erase unlabeled role intro',()=>{
 const input=[{title:'Engineer',description:'We are a growing company. Our mission is to deliver products and support customers across the world. We believe customers deserve great service.\n\nUnique introduction for engineer.'},{title:'Engineer II',description:'We are a growing company. Our mission is to deliver products and support customers across the world. We believe customers deserve great service.\n\nUnique introduction for engineer II.'}];
 assert.deepEqual(roleDescriptions(input),input.map(x=>x.description));
});
test('Lever list sections remain source-authored and role-specific skill extraction excludes generic blurb',()=>{
 const rows=normalize('LEVER',[{id:'abc',text:'Designer',descriptionPlain:'Who are we?\n\nWe make Python products.',lists:[{text:'Responsibilities',content:'<li>Create Figma prototypes.</li>'},{text:'Requirements',content:'<li>Two years of design experience.</li>'}],additionalPlain:'Our benefits\n\nFree snacks and team events.',applyUrl:'https://jobs.lever.co/example/abc/apply'}],'company','https://jobs.lever.co/example');
 assert.match(rows[0].description,/Responsibilities/);assert.match(rows[0].description,/Two years of design experience/);assert.doesNotMatch(rows[0].description,/Python|Free snacks/);assert.deepEqual(rows[0].skills,['Figma']);
});

test('generic repeated cross-title company text never masquerades as a role',()=>{
 const generic='Acme is on a mission to help customers. Founded in 2021, we support customers and build the amazing software products. We are a remote-first company headquartered in the Bay Area.';
 const rows=normalize('GREENHOUSE',{jobs:[listing(1,'Marketing Manager',generic),listing(2,'Security Engineer',generic)]},'company','https://job-boards.greenhouse.io/example');
 assert.ok(rows.every(x=>x.description===''&&x.skills.length===0));
});
test('non-numeric advertised internship stipend survives generic benefits block exactly',()=>{
 const [role]=roleDescriptions([{title:'Intern',description:'About the Role\n\nBuild Python services.\n\nBenefits\n\nFree snacks.\n\nCompetitive internship stipend.\n\nRewarding Experience: Competitive stipend and exposure to projects.\n\nFun events.'}]);
 assert.match(role,/Competitive internship stipend\./);assert.match(role,/Rewarding Experience: Competitive stipend and exposure to projects\./);assert.doesNotMatch(role,/Free snacks|Fun events/);
});
