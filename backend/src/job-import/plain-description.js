'use strict';
const he = require('he');
const {parseFragment}=require('parse5');
// Public employer markup is untrusted. Decode bounded layers, use a standards-
// based HTML parser, then walk text nodes iteratively; never render the HTML.
const MAX_INPUT=100000,MAX_OUTPUT=50000,MAX_NODES=12000,MAX_DEPTH=80;
const skipped=new Set(['script','style','head','iframe','object','embed','svg','template','noscript','form','input','button','img','audio','video','canvas','math']);
const blocks=new Set(['address','article','aside','blockquote','dd','div','dl','dt','fieldset','figcaption','figure','footer','header','h1','h2','h3','h4','h5','h6','hr','main','nav','ol','p','pre','section','table','tbody','thead','tfoot','tr','ul']);
function renderText(raw){
  const root=parseFragment(raw);
  const output=[], stack=[{node:root,depth:0}];let nodes=0,length=0;
  const pushText=text=>{if(length<MAX_OUTPUT){const remainder=MAX_OUTPUT-length;const value=text.slice(0,remainder);output.push(value);length+=value.length;}};
  while(stack.length&&nodes++<MAX_NODES&&length<MAX_OUTPUT){
    const entry=stack.pop(),node=entry.node;
    if(entry.end){pushText(entry.end);continue;}
    if(entry.depth>MAX_DEPTH)continue;
    if(node.nodeName==='\x23text'){pushText(String(node.value||'').replace(/\s+/g,' '));continue;}
    const tag=node.tagName;
    if(skipped.has(tag)||node.nodeName==='\x23comment')continue;
    if(tag==='br'){pushText('\n');continue;}
    if(tag==='li'){pushText('\n• ');stack.push({node,end:'\n',depth:entry.depth});}
    else if(blocks.has(tag)){pushText('\n\n');stack.push({node,end:'\n\n',depth:entry.depth});}
    else if(tag==='td'||tag==='th'){stack.push({node,end:' — ',depth:entry.depth});}
    const children=node.childNodes||[];
    for(let i=Math.min(children.length,MAX_NODES)-1;i>=0;i--)stack.push({node:children[i],depth:entry.depth+1});
  }
  return output.join('');
}
function plainDescription(input){
  let raw=String(input??'').slice(0,MAX_INPUT);
  for(let n=0;n<8;n++){
    const decoded=he.decode(raw,{isAttributeValue:false});
    if(decoded===raw)break;
    raw=decoded;
  }
  const containsHtml=/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s|\/?\s*>)/.test(raw)||/<!--/.test(raw);
  return (containsHtml?renderText(raw):raw).replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/[\t\u00a0]+/g,' ').replace(/[ ]+\n/g,'\n').replace(/\n[ ]+/g,'\n').replace(/\n{3,}/g,'\n\n').trim().slice(0,MAX_OUTPUT);
}
module.exports={plainDescription};
