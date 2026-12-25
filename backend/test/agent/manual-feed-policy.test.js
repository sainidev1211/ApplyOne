'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {isIndiaLocation,isEnglishListing,isVerifiedManualListing}=require('../../src/search/manual-feed-policy.js');
const jd='We are looking for an engineer to work with our team. You will build services and support the development of new products. Experience with JavaScript is preferred.';
test('India cities and expressly India-remote only',()=>{
 for(const l of ['Bengaluru, Karnataka, India','Remote - India','Bangalore','Gurugram','Chennai (Hybrid)','India','Noida, Uttar Pradesh'])assert.equal(isIndiaLocation(l),true,l);
 for(const l of ['Remote','Virtual','Tokyo','New York','Indianapolis, Indiana','London',''])assert.equal(isIndiaLocation(l),false,l);
});
test('real English prose requires English evidence and Latin title and description',()=>{
 assert.equal(isEnglishListing('Software Engineer',jd),true);
 for(const pair of [['ソフトウェアエンジニア',jd],['Engineer','日本語の求人情報です。'],['Engineer','Buscamos una persona con experiencia para desarrollar sistemas y trabajar en nuestro equipo de proyectos.'],['Engineer','React Python SQL'],['Engineer','']])assert.equal(isEnglishListing(...pair),false,pair.join(' / '));
});
test('source ownership, approved official URL, freshness and content policy all required',()=>{
 const source={companyId:'company',provider:'LEVER',boardUrl:'https://jobs.lever.co/example'};
 const job={companyId:'company',sourceName:'LEVER',lastSeenAt:new Date(),title:'Software Engineer',location:'India',description:jd,applyUrl:'https://jobs.lever.co/example/123/apply'};
 assert.equal(isVerifiedManualListing(job,source),true);
 for(const patch of [{companyId:'other'},{sourceName:'GREENHOUSE'},{applyUrl:'https://jobs.lever.co/other/123/apply'},{applyUrl:'https://example.com/job'},{lastSeenAt:new Date(0)},{location:'Remote'},{description:''}])assert.equal(isVerifiedManualListing({...job,...patch},source),false);
});
