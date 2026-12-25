'use strict';
// Real local frontend. All API calls go to the actual Nest server; no fixture records or write simulation.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const {resolveStatic}=require('./static-routes.cjs');
const root=path.resolve(__dirname,'../dist-real');
if(!fs.existsSync(path.join(root,'index.html'))) throw Error('Build the real local frontend first.');
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.ico':'image/x-icon','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.json':'application/json','.txt':'text/plain','.xml':'application/xml; charset=utf-8'};
const adminRoute=/^\/(portal-access|admin(?:-login)?)(?:\/|$)/;
const google=process.env.LOCAL_GOOGLE_ENABLED==='true' && /^[\w.-]+\.apps\.googleusercontent\.com$/.test(process.env.GOOGLE_CLIENT_ID||'');
const razorpay=process.env.ENABLE_NEW_CHECKOUT==='true' && ((process.env.RAZORPAY_TEST_MODE==='true' && (process.env.RAZORPAY_KEY_ID||'').startsWith('rzp_test_'))||(process.env.ENABLE_LIVE_CHECKOUT==='true'&&process.env.RAZORPAY_TEST_MODE==='false'&&(process.env.RAZORPAY_KEY_ID||'').startsWith('rzp_live_'))) && !!process.env.RAZORPAY_KEY_SECRET && !!process.env.RAZORPAY_WEBHOOK_SECRET;
const scriptHosts=[google?'https://accounts.google.com/gsi/client':'',razorpay?'https://checkout.razorpay.com':''].filter(Boolean).join(' ');
const frameHosts=[google?'https://accounts.google.com/gsi/':'',razorpay?'https://api.razorpay.com https://checkout.razorpay.com':''].filter(Boolean).join(' ');
const connectHosts=frameHosts;
const csp=`default-src 'self'; script-src 'self' ${scriptHosts}; style-src 'self' 'unsafe-inline' ${google?'https://accounts.google.com/gsi/style':''}; connect-src 'self' http://localhost:3002 http://127.0.0.1:3002 ${connectHosts}; font-src 'self' data:; img-src 'self' data: blob: ${google?'https://*.googleusercontent.com':''}; frame-src ${frameHosts||"'none'"}; frame-ancestors 'none'; form-action 'self'; object-src 'none'; base-uri 'none'`;

function start(port,admin) {
 const server=http.createServer((req,res)=>{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end();}
  if(!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host)){res.writeHead(400);return res.end();}
  let url;try{url=new URL(req.url,'http://localhost:'+port);}catch{res.writeHead(400);return res.end();}
  const file=path.resolve(root,'.'+url.pathname);
  if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()&&path.extname(file)!=='.html'){
   res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});return req.method==='HEAD'?res.end():fs.createReadStream(file).pipe(res);
  }
  if(admin&&!adminRoute.test(url.pathname)){res.writeHead(302,{Location:'/portal-access/login'});return res.end();}
  if(!admin&&adminRoute.test(url.pathname)){res.writeHead(404,{'Content-Type':'text/plain'});return res.end('Not available on applicant portal.');}
  const response=resolveStatic(root,url.pathname);
  res.writeHead(response.status,{...response.headers,'Content-Type':types['.html'],'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':admin?csp.replace(/frame-src [^;]+;/,'frame-src blob:;'):csp,'Cross-Origin-Opener-Policy':google?'same-origin-allow-popups':'same-origin'});
  return req.method==='HEAD'?res.end():fs.createReadStream(response.file).pipe(res);
 });
 server.on('error',e=>{console.error(e.message);process.exit(1);});server.listen(port,'127.0.0.1',()=>console.log((admin?'Admin':'Applicant')+' portal: http://localhost:'+port+(admin?'/portal-access/login':'/')));
}
start(3000,false);start(3001,true);
