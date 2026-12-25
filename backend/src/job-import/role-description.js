'use strict';
const {createHash}=require('node:crypto');

// Only remove employer boilerplate with explicit section boundaries or exact
// repeated company-introduction evidence. Keep original role text verbatim.
const roleHeading=/^(?:about (?:the|this) (?:role|job|position|opportunity)|(?:the |your )?(?:role|job|position|opportunity)(?: overview| description| summary)?|(?:job |role |key |main |core |primary |essential |day.to.day |your )?(?:responsibilities|duties|requirements|qualifications|skills|expectations|experience)(?: and (?:qualifications|skills|experience|requirements|responsibilities))?|(?:minimum|basic|required|preferred|desired|essential|additional|nice.to.have) (?:qualifications|requirements|skills|experience)|what (?:you(?:'|’)ll|you will|you would) (?:do|bring|need|be doing|work on)|what (?:we(?:'|’)re|we are) looking for|what we (?:expect|need)|who (?:you are|we are looking for)|how you(?:'|’)ll make an impact|you(?:'|’)ll (?:be|have|need)|eligibility|compensation|salary|stipend|work (?:location|arrangement|schedule)|location)$/i;
const genericHeading=/^(?:about us|about (?:the |our )?(?:company|organization|organisation|business|team|product|platform)|about [A-Z][\w .&'-]{1,65}|who (?:are we|we are)|our (?:story|mission|vision|values|culture|team|company|product|platform|journey)|why (?:join us|work with us|choose us|us)|(?:company|corporate) (?:overview|background|profile|introduction)|(?:our )?(?:benefits|perks|perks and benefits|benefits and perks|culture)|benefits of (?:joining|working at) [\w .&\'-]{2,70}|what we offer|equal opportunity(?: employer)?|diversity(?: and inclusion)?|life at [\w .&'-]{2,70})$/;
const genericHeadingLower=/^(?:about us|about (?:the |our )?(?:company|organization|organisation|business|team|product|platform)|who (?:are we|we are)|our (?:story|mission|vision|values|culture|team|company|product|platform|journey)|why (?:join us|work with us|choose us|us)|(?:company|corporate) (?:overview|background|profile|introduction)|(?:our )?(?:benefits|perks|perks and benefits|benefits and perks|culture)|benefits of (?:joining|working at) [\w .&\'-]{2,70}|what we offer|equal opportunity(?: employer)?|diversity(?: and inclusion)?|life at [\w .&'-]{2,70})$/i;
const actionable=/\b(?:responsibilit(?:y|ies)|qualifications?|requirements?|eligibility|must (?:have|be|possess)|(?:years?|months?) (?:of |relevant )?(?:experience|internship)|work (?:authorization|authorisation|permit|hours|schedule|location|from home)|visa|sponsorship|stipend|salary|compensation|pay range|hourly rate|relocation|hybrid|on.site|remote|full.time|part.time|contract duration|(?:start|end) date|(?:minimum|required|preferred) (?:experience|degree|skills)|(?:bachelor|master)(?:'s|’s)? degree|(?:you|candidate|applicant) (?:will|must|should|need to|are required)|this (?:role|position|job|internship)|(?:build|design|implement|develop|maintain|manage|analyse|analyze|test|write|deliver|lead|support|monitor|coordinate|collaborate)\s+(?:our|the|a|an|with|on|high|scalable|production|Python|JavaScript|React|SQL|software|customer|technical|system|secure|web)\b)\b/i;
// Concrete applicant obligations/conditions survive even beneath a benefits heading.
const conditionCue=/\b(?:visa|work (?:authorization|authorisation|permit)|sponsorship|relocation|must (?:have|be|possess)|(?:years?|months?) (?:of |relevant )?(?:experience|internship)|(?:salary|stipend|compensation|pay|rate)\s*(?:[:=]|of|from|between)\s*(?:[$₹£€]|INR|USD|GBP|EUR|\d)|(?:[$₹£€]|INR|USD|GBP|EUR)\s*\d[^\n]*(?:per (?:month|hour|year)|\/mo(?:nth)?|\/hr)|(?:you|candidate|applicant) (?:will|must|should|need to|are required)|(?:this|the) (?:role|position|job|internship) (?:requires|is|will|involves|offers)|(?:we(?:'|’)re|we are|[\w&.-]+ is) (?:hiring|seeking|looking for)|(?:minimum|required|preferred) (?:experience|degree|skills)|(?:bachelor|master)(?:'s|’s)? degree|(?:remote|hybrid|on.site) (?:role|position|only)|(?:\d+\s*(?:days|hours) per week)|(?:rotating|night|weekend) shifts)\b/i;
const payOrWorkCue=/\b(?:stipend|paid internship|unpaid internship|visa|work (?:authorization|authorisation|permit)|sponsorship|relocation|(?:full|part).time (?:role|internship|position)|(?:remote|hybrid|on.site) (?:role|position|only)|working (?:hours|schedule)|(?:rotating|night|weekend) shifts)\b/i;
const introCue=/\b(?:we are (?:a|an|the)|our (?:mission|vision|company|story|journey|platform|product)|founded in|is (?:a|an|the) (?:global|leading|award.winning|fast.growing|technology|cybersecurity|software)|world(?:'|’)s leading|who we are|about us|headquartered in|we believe|our team|our customers)\b/i;
const keyText=s=>s.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
function classify(line){
  const clean=line.trim().replace(/^[#*]+\s*/, '').replace(/[\s:?!]+$/, '');
  if(!clean||clean.length>100||/^[-•]/.test(clean))return '';
  if(roleHeading.test(clean))return 'role';
  if(genericHeadingLower.test(clean)||genericHeading.test(clean))return 'generic';
  return '';
}
function sections(text){
  const output=[];let current={kind:'unknown',lines:[]};
  for(const line of text.split('\n')){
    const kind=classify(line);
    if(kind){if(current.lines.length)output.push(current);current={kind,lines:[line]};}
    else current.lines.push(line);
  }
  if(current.lines.length)output.push(current);
  return output.map(x=>({kind:x.kind,text:x.lines.join('\n').trim()})).filter(x=>x.text);
}
function extractExplicit(text){
  const parts=sections(text);const knownRole=parts.some(x=>x.kind==='role'&&x.text.split('\n').slice(1).join('').trim());
  if(knownRole)return parts.map(x=>{
    if(x.kind!=='generic')return x.text;
    const lines=x.text.split('\n');const body=lines.slice(1).join('\n');
    if(conditionCue.test(body)||(!/^benefits|^perks|^what we offer/i.test(x.text)&&actionable.test(body)))return x.text;
    // Preserve exact advertised applicant pay/work terms even when mixed into
    // a generic benefits block, without retaining the rest of the boilerplate.
    const relevant=lines.slice(1).filter(line=>payOrWorkCue.test(line));
    return relevant.join('\n');
  }).filter(Boolean).join('\n\n');
  // A clearly labeled company-only description is not a JD. Unlabeled prose
  // remains intact unless cross-post comparison provides stronger evidence.
  if(parts.length&&parts.every(x=>x.kind==='generic')&&!parts.some(x=>conditionCue.test(x.text.split('\n').slice(1).join('\n'))))return '';
  return text.trim();
}
function prefixBlocks(text){
  const blocks=text.split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean);
  const keys=[];
  let length=0;
  const explicitIntro=classify(blocks[0]?.split('\n')[0]||'')==='generic'||introCue.test(blocks[0]||'');
  for(const block of blocks.slice(0,60)){
    if(conditionCue.test(block)||(!explicitIntro&&actionable.test(block))||block.split('\n').some(line=>classify(line)==='role')||/^[-•]?\s*(?:Build|Design|Implement|Develop|Manage|Maintain|Lead|Monitor|Coordinate|Collaborate|Write|Test)\b/.test(block))break;
    length+=block.length;
    if(length>15000)break;
    keys.push(block);
  }
  return {blocks,keys};
}
function roleDescriptions(jobs){
  const prefixes=new Map();
  const parsed=jobs.map(job=>{
    const text=String(job.description||'').trim();
    const {blocks,keys}=prefixBlocks(text);
    const title=keyText(job.title);
    // Exact normalized initial paragraphs from at least three titles, including
    // a substantial company cue. Do not learn on any role-specific headings.
    let previous='';let cue=false;let length=0;
    const candidates=[];
    keys.forEach((block,i)=>{
      cue||=introCue.test(block)||classify(block)==='generic';length+=block.length;
      previous=createHash('sha256').update(previous+'\0'+keyText(block)).digest('hex');
      if(!cue||length<140) return;
      const titles=prefixes.get(previous)||new Set();if(titles.size<3)titles.add(title);prefixes.set(previous,titles);
      candidates.push({hash:previous,count:i+1});
    });
    return {text,blocks,candidates};
  });
  return parsed.map(({text,blocks,candidates})=>{
    let count=0;
    for(const candidate of candidates)if(prefixes.get(candidate.hash)?.size>=3)count=candidate.count;
    return extractExplicit(count?blocks.slice(count).join('\n\n'):text);
  });
}
function hasRoleEvidence(text){return sections(text).some(x=>x.kind==='role'&&x.text.split('\n').slice(1).join('').trim())||conditionCue.test(text)||/^(?:[-•]\s*)?(?:Build|Design|Implement|Develop|Manage|Maintain|Lead|Monitor|Coordinate|Collaborate|Write|Test)\b/m.test(text);}
module.exports={roleDescriptions,hasRoleEvidence};
