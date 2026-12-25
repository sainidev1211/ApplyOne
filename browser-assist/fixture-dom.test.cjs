'use strict';
// Optional actual HTML DOM runtime test (jsdom). Start fixture-server.cjs first.
// npm install --no-save --ignore-scripts jsdom in an isolated test folder; set JSDOM_MODULE to its absolute directory.
const assert=require('node:assert/strict'),{JSDOM}=require(process.env.JSDOM_MODULE||'jsdom');
(async()=>{
 const dom=await JSDOM.fromURL('http://127.0.0.1:4177/fixture.html',{resources:'usable',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(window){window.HTMLElement.prototype.getBoundingClientRect=()=>({width:100,height:20});}});
 await new Promise((resolve,reject)=>{if(dom.window.document.readyState==='complete')return resolve();dom.window.addEventListener('load',resolve,{once:true});setTimeout(()=>reject(Error('Controlled resource load timeout')),5000).unref();});
 const d=dom.window.document,field=id=>d.getElementById(id);
 assert.equal(field('email').value,'');field('inspect').click();assert.match(field('result').textContent,/Review:/);assert.equal(field('email').value,'');field('fill').click();
 assert.equal(field('first_name').value,'Fixture');assert.equal(field('last_name').value,'Candidate');assert.equal(field('email').value,'fixture@example.test');assert.equal(field('phone').value,'+1 555 0100');
 for(const id of ['visa','answer','resume','captcha'])assert.equal(field(id).value,'');
 assert.match(field('result').textContent,/Submit count 0/);
 assert.equal((await fetch('http://127.0.0.1:4177/fixture.html',{method:'POST',body:'fictional'})).status,404);
 dom.window.close();console.log('PASS actual served HTML DOM review/approval and selected synthetic field values, protected controls unchanged, no submit. Layout shim; not a real Chrome extension test.');
})().catch(e=>{console.error(e.message);process.exit(1)});
