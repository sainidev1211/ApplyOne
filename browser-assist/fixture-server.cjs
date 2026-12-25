'use strict';
const {createServer}=require('node:http'),{readFileSync}=require('node:fs'),{join}=require('node:path');
const files={'/fixture.html':['fixture/fixture.html','text/html; charset=utf-8'],'/fixture.js':['fixture/fixture.js','text/javascript; charset=utf-8'],'/core.js':['core.js','text/javascript; charset=utf-8']};
const server=createServer((req,res)=>{const f=files[req.url];if(req.method!=='GET'||!f){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':f[1],'Content-Security-Policy':"default-src 'none'; script-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'"});res.end(readFileSync(join(__dirname,f[0])));});
server.listen(4177,'127.0.0.1',()=>console.log('Synthetic form only: http://127.0.0.1:4177/fixture.html'));
