'use strict';
const {createSign}=require('node:crypto');
const {TABLES,header}=require('./projection.js');
const TOKEN='https://oauth2.googleapis.com/token',DRIVE='https://www.googleapis.com/drive/v3',SHEETS='https://sheets.googleapis.com/v4/spreadsheets';
const idPattern=/^[A-Za-z0-9_-]{8,200}$/;
const settings=(env=process.env)=>({
 enabled:env.OPERATIONAL_SHEETS_ENABLED==='true',
 spreadsheetId:env.OPERATIONAL_SHEETS_SPREADSHEET_ID,
 owner:env.OPERATIONAL_SHEETS_OWNER_EMAIL?.toLowerCase().trim(),
 account:env.OPERATIONAL_SHEETS_SERVICE_ACCOUNT_EMAIL?.toLowerCase().trim(),
 privateKey:env.OPERATIONAL_SHEETS_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g,'\n'),
});
function configured(c){return !!(c.enabled&&idPattern.test(c.spreadsheetId||'')&&c.owner&&c.account&&c.owner!==c.account&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.owner)&&/^[^\s@]+@[^\s@]+\.gserviceaccount\.com$/.test(c.account)&&c.privateKey)}
function assertACL(file,permissions,c){
 if(!file||file.id!==c.spreadsheetId||file.trashed||file.driveId||file.mimeType!=='application/vnd.google-apps.spreadsheet'||file.owners?.length!==1||file.owners[0].emailAddress?.toLowerCase()!==c.owner)throw Error('Operational workbook owner or file type does not match configured private target.');
 if(permissions?.nextPageToken||permissions?.permissions?.length!==2)throw Error('Workbook ACL must contain only owner and dedicated service account.');
 const list=permissions.permissions;
 for(const p of list)if(p.type!=='user'||p.deleted||p.permissionDetails?.some(x=>x.inherited))throw Error('Shared, inherited or deleted permission rejected.');
 if(!list.some(p=>p.role==='owner'&&p.emailAddress?.toLowerCase()===c.owner)||!list.some(p=>p.role==='writer'&&p.emailAddress?.toLowerCase()===c.account))throw Error('Workbook ACL does not match exact configured owner/service-account writer.');
}
function assertTabs(metadata,headersResponse){
 const tabs=metadata?.sheets?.map(s=>s.properties);
 if(!Array.isArray(tabs)||tabs.length!==TABLES.length||TABLES.some(n=>tabs.filter(t=>t.title===n).length!==1)||tabs.some(t=>t.sheetType!=='GRID'||!Number.isSafeInteger(t.sheetId)||!Number.isSafeInteger(t.gridProperties?.rowCount)||!Number.isSafeInteger(t.gridProperties?.columnCount)))throw Error('Operational workbook tab inventory does not match the required six-tab schema.');
 if(headersResponse?.valueRanges?.length!==TABLES.length)throw Error('Required header rows unavailable.');
 for(const [i,n] of TABLES.entries()){
  const row=headersResponse.valueRanges[i]?.values?.[0];
  if(JSON.stringify(row)!==JSON.stringify(header(n)))throw Error('Workbook schema header mismatch; no data written.');
 }
 return tabs;
}
const cell=v=>({userEnteredValue:{stringValue:String(v??'')}});
function batchRequests(tabs,snapshot){
 const requests=[];
 for(const n of TABLES){
  const t=tabs.find(x=>x.title===n),rows=snapshot.rows[n];
  const col=header(n).length,needed=rows.length;
  let r=t.gridProperties.rowCount,c=t.gridProperties.columnCount;
  if(needed>r||col>c){
   r=Math.max(r,needed);c=Math.max(c,col);
   requests.push({updateSheetProperties:{properties:{sheetId:t.sheetId,gridProperties:{rowCount:r,columnCount:c}},fields:'gridProperties.rowCount,gridProperties.columnCount'}});
  }
  // Omitted trailing rows within the bounded range clear stale userEnteredValues.
  // Explicit stringValue is literal even for text prefixed with "=" (no formulas).
  requests.push({updateCells:{range:{sheetId:t.sheetId,startRowIndex:0,endRowIndex:r,startColumnIndex:0,endColumnIndex:col},rows:rows.map(row=>({values:row.map(cell)})),fields:'userEnteredValue'}});
 }
 if(Buffer.byteLength(JSON.stringify({requests}))>8*1024*1024)throw Error('Workbook update exceeds safety limit; no partial upload.');
 return requests;
}
class OperationalGoogleClient{
 constructor(config,fetcher=fetch){this.config=config;this.fetch=fetcher;this.access=null;this.expires=0;}
 async token(){
  if(!configured(this.config))throw Error('Operational Sheets disabled or not configured.');
  if(this.access&&this.expires>Date.now()+30000)return this.access;
  const now=Math.floor(Date.now()/1000),enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
  const unsigned=enc({alg:'RS256',typ:'JWT'})+'.'+enc({iss:this.config.account,scope:'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.metadata.readonly',aud:TOKEN,iat:now,exp:now+3600});
  const signature=createSign('RSA-SHA256').update(unsigned).end().sign(this.config.privateKey).toString('base64url');
  const response=await this.fetch(TOKEN,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+signature}),signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!response.ok)throw Error('Service account token unavailable.');
  const value=await response.json();
  if(typeof value.access_token!=='string'||!value.access_token)throw Error('Service account token unavailable.');
  this.access=value.access_token;this.expires=Date.now()+Math.min(3600,Number(value.expires_in)||300)*1000;
  return this.access;
 }
 async request(url,options={}){
  if(!url.startsWith(DRIVE+'/')&&!url.startsWith(SHEETS+'/'))throw Error('Invalid Google API endpoint.');
  const response=await this.fetch(url,{...options,headers:{...options.headers,Authorization:'Bearer '+await this.token()},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok){if(response.status===401)this.access=null;throw Error('Operational workbook API unavailable (HTTP '+response.status+').')}
  return response.json();
 }
 async verifyACL(){
  const id=encodeURIComponent(this.config.spreadsheetId);
  const file=await this.request(DRIVE+'/files/'+id+'?fields=id,mimeType,owners(emailAddress),trashed,driveId');
  const permissions=await this.request(DRIVE+'/files/'+id+'/permissions?pageSize=100&fields=nextPageToken,permissions(type,role,emailAddress,deleted,permissionDetails(inherited))');
  assertACL(file,permissions,this.config);
 }
 async verify(){
  await this.verifyACL();
  const id=encodeURIComponent(this.config.spreadsheetId);
  const metadata=await this.request(SHEETS+'/'+id+'?fields=sheets(properties(sheetId,title,sheetType,gridProperties(rowCount,columnCount)))');
  const query=new URLSearchParams();for(const t of TABLES)query.append('ranges',"'"+t+"'!1:1");
  const heads=await this.request(SHEETS+'/'+id+'/values:batchGet?'+query.toString());
  return assertTabs(metadata,heads);
 }
 async replace(snapshot,stillConsented){
  const tabs=await this.verify();
  const requests=batchRequests(tabs,snapshot);
  if(!(await stillConsented()))throw Error('Consent or lease changed; no upload.');
  // Recheck permissions after the potentially slow spreadsheet metadata read.
  // Check consent/lease again last; neither provider ACL nor network completion
  // can be transacted atomically with local consent.
  await this.verifyACL();
  if(!(await stillConsented()))throw Error('Consent or lease changed; no upload.');
  return this.request(SHEETS+'/'+encodeURIComponent(this.config.spreadsheetId)+':batchUpdate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requests,includeSpreadsheetInResponse:false})});
 }
}
module.exports={settings,configured,assertACL,assertTabs,batchRequests,OperationalGoogleClient};
