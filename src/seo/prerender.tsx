/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter, Routes, Route } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { ThemeProvider } from '@/design-system/ThemeProvider';
import { MainLayout } from '@/layouts/MainLayout';
import { SeoCapture, type SeoMetadata } from '@/components/shared/SEO';
import LandingPage from '@/pages/LandingPage';
import BlogIndex from '@/pages/blog/BlogIndex';
import BlogPost from '@/pages/blog/BlogPost';
import JobAutomationGuide from '@/pages/JobAutomationGuide';
import JobsDirectory from '@/pages/jobs/JobsDirectory';
import PrivacyPolicy from '@/pages/PrivacyPolicy';
import TermsOfService from '@/pages/TermsOfService';
import NotFound from '@/pages/NotFound';
import { BLOG_POSTS } from '@/data/blogPosts';
import { automationGuide } from '@/data/automationGuide';

const PUBLIC_PATHS=['/', '/blog', automationGuide.path, '/privacy','/terms','/jobs', ...BLOG_POSTS.map(post=>'/blog/'+post.slug)];
const output=path.resolve(process.argv[2]||'dist');
const shell=fs.readFileSync(path.join(output,'index.html'),'utf8');
const escape=(value:string)=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function replaceMeta(html:string, attribute:'name'|'property', key:string, value:string){
  const pattern=new RegExp('<meta\\s+'+attribute+'="'+key+'"\\s+content="[^"]*"\\s*/?>','s');
  const node='<meta '+attribute+'="'+key+'" content="'+escape(value)+'" />';
  return pattern.test(html)?html.replace(pattern,()=>node):html.replace('</head>',()=>node+'\n</head>');
}
function documentFor(metadata:SeoMetadata, markup:string){
  let html=shell.replace(/<title>.*?<\/title>/s,()=>'<title>'+escape(metadata.title)+'</title>')
    .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/s,()=>'<link rel="canonical" href="'+escape(metadata.canonical)+'" />');
  const pairs:Array<['name'|'property',string,string]>=[
    ['name','description',metadata.description], ['name','robots',metadata.robots],
    ['property','og:title',metadata.title], ['property','og:description',metadata.description],
    ['property','og:url',metadata.canonical], ['property','og:type',metadata.ogType],
    ['property','og:image',metadata.image], ['name','twitter:title',metadata.title],
    ['name','twitter:description',metadata.description], ['name','twitter:image',metadata.image],
  ];
  for(const [attribute,key,value] of pairs) html=replaceMeta(html,attribute,key,value);
  if(!html.includes('<div id="root"></div>')) throw Error('Unexpected Vite shell: root missing.');
  return html.replace('<div id="root"></div>',()=>'<div id="root">'+markup+'</div>');
}
function render(url:string){
  let metadata:SeoMetadata|undefined;
  const markup=renderToString(<StaticRouter location={url}><MotionConfig reducedMotion="user"><ThemeProvider defaultTheme="light">
    <SeoCapture.Provider value={value=>{if(metadata)throw Error('Duplicate page metadata: '+url); metadata=value;}}>
      <Routes><Route element={<MainLayout/>}>
        <Route path="/" element={<LandingPage/>}/>
        <Route path="/blog" element={<BlogIndex/>}/>
        <Route path="/blog/:slug" element={<BlogPost/>}/>
        <Route path={automationGuide.path} element={<JobAutomationGuide/>}/>
        <Route path="/jobs" element={<JobsDirectory/>}/>
        <Route path="/privacy" element={<PrivacyPolicy/>}/>
        <Route path="/terms" element={<TermsOfService/>}/>
        <Route path="*" element={<NotFound/>}/>
      </Route></Routes>
    </SeoCapture.Provider>
  </ThemeProvider></MotionConfig></StaticRouter>);
  if(!metadata||!markup.includes('<h1')) throw Error('Public page missing metadata or H1: '+url);
  return {metadata,markup};
}
// Auth, dashboard and legacy search redirects keep the SPA shell with noindex at
// the very first response; they must not inherit statically rendered home content.
const privateShell=replaceMeta(shell,'name','robots','noindex, nofollow')
  .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/s,'');
fs.writeFileSync(path.join(output,'app-shell.html'),privateShell);

for(const url of PUBLIC_PATHS){
  const {metadata,markup}=render(url);
  if(metadata.canonical!=='https://www.applyone.co.in'+url||!metadata.robots.startsWith('index,'))
    throw Error('Unexpected page canonical or robots: '+url);
  const filename=url==='/'?'index.html':url.slice(1)+'.html';
  const target=path.join(output,filename);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  let html=documentFor(metadata,markup);
  if(url==='/'){
    // The landing stylesheet belongs to a lazy-loaded client chunk. Include it
    // in the initial document so static visitors see the same styled content.
    const landingCss=fs.readdirSync(path.join(output,'assets')).filter(file=>/^LandingPage-.*\.css$/.test(file));
    if(landingCss.length!==1) throw Error('Expected one built landing stylesheet');
    html=html.replace('</head>',()=>'<link rel="stylesheet" crossorigin href="/assets/'+landingCss[0]+'" />\n</head>');
  }
  fs.writeFileSync(target,html);
}
// Vercel static 404 behavior uses this file for missing routes; app navigation
// also presents the same not-found component rather than redirecting home.
const {metadata,markup}=render('/__not_found__');
fs.writeFileSync(path.join(output,'404.html'),documentFor({...metadata,canonical:'https://www.applyone.co.in/404'},markup).replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/s,''));
console.log('Prerendered '+PUBLIC_PATHS.length+' indexable public pages and non-indexable app shell/404.');
