import fs from 'node:fs';
import path from 'node:path';
import {automationGuide as guide} from '../src/data/automationGuide.ts';
const output=process.argv[2]||'dist';
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const index=fs.readFileSync(path.join(output,'index.html'),'utf8');
const title=esc(guide.title+' | ApplyOne'),desc=esc(guide.description),url='https://www.applyone.co.in'+guide.path;
const html=index.replace(/<title>.*?<\/title>/s,'<title>'+title+'</title>')
 .replace(/(<meta\s+name="description"\s+content=")[^"]*"/s,'$1'+desc+'"')
 .replace(/(<link\s+rel="canonical"\s+href=")[^"]*"/s,'$1'+url+'"')
 .replace(/(<meta\s+property="og:title"\s+content=")[^"]*"/s,'$1'+title+'"')
 .replace(/(<meta\s+property="og:description"\s+content=")[^"]*"/s,'$1'+desc+'"')
 .replace(/(<meta\s+property="og:url"\s+content=")[^"]*"/s,'$1'+url+'"')
 .replace('<div id="root"></div>','<div id="root"><main><h1>'+esc(guide.title)+'</h1><p>'+desc+'</p><p><a href="/jobs">Browse current jobs and internships free</a> · <a href="/#pricing">Compare automation plans</a></p>'+guide.sections.map(s=>'<section><h2>'+esc(s.heading)+'</h2><p>'+esc(s.body)+'</p></section>').join('')+'</main></div>');
if(!html.includes(esc(guide.title))||!html.includes(url)||!html.includes('<main>'))throw Error('SEO prerender failed');
fs.writeFileSync(path.join(output,'job-application-automation.html'),html);
