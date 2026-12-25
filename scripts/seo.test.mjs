import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {resolveStatic,routeMatches}=require('./static-routes.cjs');
const config=require('../vercel.json');
const root=path.resolve(process.argv[2]||'dist');
const site='https://www.applyone.co.in';
const read=file=>fs.readFileSync(file,'utf8');
const sitemap=read(path.join(root,'sitemap.xml'));
const urls=Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g),m=>m[1]);
const attr=(html,key,attribute='name')=>Array.from(html.matchAll(new RegExp('<meta\\s+'+attribute+'="'+key+'"\\s+content="([^"]*)"','g')),m=>m[1]);
const canonical=html=>Array.from(html.matchAll(/<link\s+rel="canonical"\s+href="([^"]*)"/g),m=>m[1]);

test('all sitemap URLs prerender real visible public content and unique self-canonical metadata',()=>{
  assert.equal(urls.length,10);assert.equal(new Set(urls).size,10);
  const titles=new Set();
  for(const url of urls){
    const uri=new URL(url);
    assert.equal(uri.origin,site);
    const {status,file}=resolveStatic(root,uri.pathname);
    assert.equal(status,200,url);
    const html=read(file);
    assert.ok(html.length>5000,url+' shell');
    assert.ok(!html.includes('<div id="root"></div>'),url+' empty content');
    assert.equal((html.match(/<h1\b/g)||[]).length,1,url+' H1');
    assert.ok(html.includes('href="/jobs"'),url+' internal links');
    assert.deepEqual(canonical(html),[url],url+' canonical');
    assert.equal(attr(html,'description').length,1,url+' description');
    assert.match(attr(html,'description')[0],/\S+/);
    assert.deepEqual(attr(html,'og:url','property'),[url]);
    assert.match(attr(html,'og:image','property')[0],/^https:\/\/www\.applyone\.co\.in\//);
    assert.match(attr(html,'robots')[0],/^index, follow/);
    titles.add(html.match(/<title>(.*?)<\/title>/s)[1]);
  }
  assert.equal(titles.size,urls.length,'unique titles');
  assert.match(read(path.join(root,'index.html')),/href="\/assets\/LandingPage-[^"]+\.css"/);
});
test('private, login, admin and dynamic legacy paths retain a real noindex SPA shell',()=>{
  for(const {source,destination} of config.rewrites.filter(r=>r.destination==='/app-shell.html')){
    const pathname=source.replace(/:[^/]+/g,'seo-test');
    const result=resolveStatic(root,pathname);
    assert.equal(result.status,200,pathname);
    assert.equal(result.file,path.join(root,'app-shell.html'));
    assert.match(result.headers['X-Robots-Tag'],/^noindex,/);
    assert.deepEqual(attr(read(result.file),'robots'),['noindex, nofollow']);
    assert.deepEqual(canonical(read(result.file)),[]);
  }
});
test('unknown routes and nonexistent blog slugs do not rewrite to home or swallow APIs',()=>{
  for(const pathname of ['/missing','/blog/missing','/dashboard/unknown','/api/v1/auth/google/config','/health/ready']){
    const matching=config.rewrites.find(r=>routeMatches(r.source,pathname));
    assert.equal(matching,undefined,pathname);
    const result=resolveStatic(root,pathname);
    assert.equal(result.status,404,pathname);
    assert.equal(result.file,path.join(root,'404.html'));
    const html=read(result.file);
    assert.match(html,/<h1[^>]*>Page not found<\/h1>/);
    assert.deepEqual(attr(html,'robots'),['noindex, nofollow']);
  }
});
test('loopback HTTP serves all 10 prerendered public URLs, noindex auth and 404s',async()=>{
  const server=http.createServer((req,res)=>{
    const p=new URL(req.url,'http://localhost').pathname;
    const result=resolveStatic(root,p);
    res.writeHead(result.status,{'Content-Type':'text/html; charset=utf-8',...result.headers});
    res.end(read(result.file));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    const local='http://127.0.0.1:'+server.address().port;
    for(const url of urls){
      const response=await fetch(local+new URL(url).pathname);
      assert.equal(response.status,200);
      assert.deepEqual(canonical(await response.text()),[url]);
    }
    for(const uri of ['/login','/signup','/dashboard','/admin-login','/admin/campaigns/example']){
      const response=await fetch(local+uri);
      assert.equal(response.status,200);assert.match(response.headers.get('x-robots-tag'),/^noindex,/);
      assert.match(await response.text(),/content="noindex, nofollow"/);
    }
    for(const uri of ['/not-found','/blog/unknown','/api/v1/missing']){
      const response=await fetch(local+uri);
      assert.equal(response.status,404);
      assert.match(await response.text(),/Page not found/);
    }
  }finally{await new Promise(resolve=>server.close(resolve));}
});


test('public page anchors and internal links lead to real routes; bold article links stay clickable',()=>{
  const allPublic=new Map(urls.map(url=>{
    const pathname=new URL(url).pathname;
    return [pathname,read(resolveStatic(root,pathname).file)];
  }));
  for(const [pathname,html] of allPublic){
    const links=Array.from(html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g),m=>m[1].replaceAll('&amp;','&'));
    for(const href of links){
      const target=new URL(href,site+pathname);
      if(target.origin!==site)continue;
      const result=resolveStatic(root,target.pathname);
      assert.equal(result.status,200,pathname+' broken link: '+href);
      if(target.hash){
        const destination=allPublic.get(target.pathname);
        assert.ok(destination,pathname+' fragment points to non-public page: '+href);
        const ids=Array.from(destination.matchAll(/\bid="([^"]+)"/g),m=>m[1]);
        assert.ok(ids.includes(decodeURIComponent(target.hash.slice(1))),pathname+' missing fragment target: '+href);
      }
    }
    if(pathname.startsWith('/blog/')){
      assert.doesNotMatch(html,/\[[^\]]+\]\(\/[^)]+\)/,pathname+' contains unresolved Markdown link');
      assert.match(html,/href="\/#pricing"/,pathname+' pricing link must be clickable and target a real section');
    }
  }
  const walkthrough=allPublic.get('/blog/how-to-apply-for-tech-jobs-through-applyone');
  assert.doesNotMatch(walkthrough,/Uncapped application throughput|85%\+/);
  assert.match(walkthrough,/150 application attempts/);
});
