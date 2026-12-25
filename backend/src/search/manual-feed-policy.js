'use strict';
const {belongsToBoard}=require('../job-import/provider-core.js');
const {plainDescription}=require('../job-import/plain-description.js');
// Explicit India work location only: a generic "Remote" listing is not evidence
// of eligibility in India. Use a conservative 100% India rule, never pad the feed.
const indiaLocations=['India','Bengaluru','Bangalore','Mumbai','New Delhi','Delhi','NCR','Gurugram','Gurgaon','Noida','Greater Noida','Hyderabad','Chennai','Pune','Kolkata','Ahmedabad','Gandhinagar','Jaipur','Chandigarh','Mohali','Panchkula','Kochi','Cochin','Thiruvananthapuram','Trivandrum','Coimbatore','Indore','Bhopal','Nagpur','Lucknow','Bhubaneswar','Visakhapatnam','Vizag','Surat','Vadodara','Mysuru','Mysore','Mangaluru','Mangalore','Patna','Ranchi','Guwahati','Dehradun','Goa','Navi Mumbai','Thane','Nashik','Raipur','Kanpur','Faridabad','Ghaziabad','Amritsar','Ludhiana','Rajkot','Kozhikode','Madurai','Tiruchirappalli','Maharashtra','Karnataka','Telangana','Tamil Nadu','Kerala','Rajasthan','Uttar Pradesh','Madhya Pradesh','West Bengal','Gujarat','Haryana','Punjab','Odisha','Andhra Pradesh','Uttarakhand','Jharkhand','Bihar','Chhattisgarh','Assam'];
const indiaPattern=new RegExp('(?:^|[^a-z])(?:'+indiaLocations.join('|')+')(?:$|[^a-z])','i');
function isIndiaLocation(location) {
  if(typeof location!=='string'||!indiaPattern.test(location))return false;
  // Reject common foreign qualifiers and false matches; multiple locations
  // including India are accepted only if India is expressly named.
  if(/\b(?:indiana|indianapolis)\b/i.test(location))return false;
  if(/\b(?:USA|United States|UK|United Kingdom|Canada|Australia|Japan|China|Singapore|Dubai|Germany|France|Europe|New York|London|Tokyo|California|Ontario)\b/i.test(location)&&! /\bIndia\b/i.test(location))return false;
  return true;
}
const englishWords=new Set('the and for with to of in on is are be as you your our we will have has can from this that by or an at not work working experience skills team role years development ability responsibilities requirements join build support knowledge preferred must should using including within across strong excellent based opportunity'.split(' '));
function predominantlyLatin(value) {
  const letters=value.match(/\p{L}/gu)||[];
  return letters.length>0 && letters.filter(c=>/\p{Script=Latin}/u.test(c)).length/letters.length>=0.95;
}
function isEnglishListing(title,description) {
  if(typeof title!=='string'||!predominantlyLatin(title)||typeof description!=='string')return false;
  const body=plainDescription(description).slice(0,12000);
  if(!predominantlyLatin(body))return false;
  const words=body.toLowerCase().match(/[a-z]+/g)||[];
  const evidence=words.filter(w=>englishWords.has(w));
  // Require actual English prose, not just an English title or a few technical
  // keywords. Missing/uncertain descriptions are hidden rather than invented.
  return words.length>=15&&new Set(evidence).size>=5&&evidence.length>=7&&evidence.length/words.length>=0.10;
}
function passesManualPolicy(job) {
  return isIndiaLocation(job.location)&&isEnglishListing(job.title,job.description);
}
function isVerifiedManualListing(job,source,now=new Date()) {
  return !!source&&source.companyId===job.companyId&&source.provider===job.sourceName&&
    !!job.lastSeenAt&&new Date(job.lastSeenAt).getTime()>now.getTime()-36*60*60*1000&&
    belongsToBoard(job.sourceName,source.boardUrl,job.applyUrl)&&passesManualPolicy(job);
}
module.exports={indiaLocations,isIndiaLocation,isEnglishListing,passesManualPolicy,isVerifiedManualListing};
