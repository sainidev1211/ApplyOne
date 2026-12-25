// Exact frontend route model shared by loopback previews and SEO tests.
// Vercel reads vercel.json directly; this module does not deploy or proxy APIs.
const fs=require('node:fs'),path=require('node:path');
const config=require('../vercel.json');
function routeMatches(pattern,pathname){
  // The rewrite sources are explicit literal segments, with only named
  // one-segment parameters for already-supported client routes.
  const segments=pattern.split('/');
  const actual=pathname.split('/');
  return segments.length===actual.length&&segments.every((segment,i)=>
    segment.startsWith(':')?actual[i].length>0:segment===actual[i]);
}
function resolveStatic(root,pathname){
  pathname=pathname.replace(/\/+$/,'')||'/';
  const rewrite=config.rewrites.find(item=>routeMatches(item.source,pathname));
  const target=rewrite?.destination||(pathname==='/'?'/index.html':pathname);
  const resolved=path.resolve(root,'.'+target);
  const safe=resolved.startsWith(root+path.sep)&&fs.existsSync(resolved)&&fs.statSync(resolved).isFile();
  const headers=Object.fromEntries(config.headers.filter(item=>routeMatches(item.source,pathname)).flatMap(item=>item.headers.map(h=>[h.key,h.value])));
  if(pathname.endsWith('.xml'))headers['X-Robots-Tag']='noindex, follow';
  return {status:safe?200:404,file:safe?resolved:path.join(root,'404.html'),headers};
}
module.exports={routeMatches,resolveStatic};
