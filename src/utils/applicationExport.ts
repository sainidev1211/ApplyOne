/** Local CSV export: no notes, receipt references, resume fields, contact info or tracking parameters. */
export interface ExportApplication {
  company:string; title:string; location?:string|null; method?:string; state:string;
  manualStatus?:string|null; appliedAt?:string|null; reportedAt?:string|null;
  submittedAt?:string|null; attemptedAt?:string|null; updatedAt?:string|null;
  sourceName?:string|null; applicationUrl?:string|null;
}
const cell=(value:unknown)=>{
 let s=String(value??"").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,"");
 // Neutralize spreadsheet formula syntax, including leading whitespace/tab/newline.
 if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
 return '"'+s.replaceAll('"','""')+'"';
};
const publicJobUrl=(value?:string|null)=>{
 try {const u=new URL(value||"");if(u.protocol!=="https:"||u.port||u.username||u.password||!["jobs.lever.co","job-boards.greenhouse.io","boards.greenhouse.io"].includes(u.hostname))return "";u.search="";u.hash="";return u.href;}catch{return "";}
};
const date=(value?:string|null)=>{if(!value)return "";const d=new Date(value);return Number.isFinite(d.getTime())?d.toISOString():"";};
export function applicationHistoryCsv(rows:ExportApplication[]):string {
 const headers=["Company","Position","Location","Method","State","Candidate-reported progress","Reported applied date (UTC)","Employer-verified submission (UTC)","Candidate report date (UTC)","API attempt (UTC)","Last updated (UTC)","Source","Public job link"];
 const data=rows.slice(0,200).map(r=>[
  r.company,r.title,r.location,r.method||"AGENT",r.state,r.state==="USER_REPORTED"?(r.manualStatus||"SUBMITTED"):"",
  r.state==="USER_REPORTED"?date(r.appliedAt||r.reportedAt):"",r.state==="VERIFIED_SUBMITTED"?date(r.submittedAt):"",
  r.state==="USER_REPORTED"?date(r.reportedAt):"",date(r.attemptedAt),date(r.updatedAt),r.sourceName,publicJobUrl(r.applicationUrl)
 ]);
 return [headers,...data].map(row=>row.map(cell).join(",")).join("\r\n")+"\r\n";
}
