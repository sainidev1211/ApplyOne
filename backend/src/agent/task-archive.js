'use strict';
// Copy-before-CAS archival of immutable verified/uncertain tasks. A crash can
// leave two identical copies, never zero. Active copy wins read merge. Ledger
// and indexed blocking claims are not removed, changed or shortened.
const COLLECTION='application_agent_terminal_history';
const terminal=new Set(['VERIFIED_SUBMITTED','UNCERTAIN']);
const merge=(active=[],archived=[])=>[...new Map([...archived,...active].filter(t=>t?.key).map(t=>[t.key,t])).values()];
const rowId=(userId,key)=>userId+':'+key;
async function loadArchivedTasks(connection,userId){
 const rows=await connection.collection(COLLECTION).find({userId},{projection:{_id:0,task:1}}).sort({'task.updatedAt':1}).limit(2001).toArray();
 if(rows.length>2000)throw Error('Terminal history capacity requires an audited ledger migration.');
 return rows.map(r=>r.task);
}
class TaskArchive {
 constructor(connection){this.connection=connection;this.archive=connection.collection(COLLECTION);this.accounts=connection.collection('application_agent_accounts');this.ledger=connection.collection('application_automation_ledgers');}
 async init(){await this.archive.createIndex({userId:1,'task.key':1},{unique:true});}
 async move(userId,{threshold=100,max=50}={}){
  const account=await this.accounts.findOne({userId});
  if((account?.tasks?.length||0)<threshold||account.leaseUntil>new Date())return 0;
  const ledger=await this.ledger.findOne({_id:userId});const verified=new Map((ledger?.reservations||[]).map(r=>[r.reservationId,r]));
  const rows=(account.tasks||[]).filter(t=>{
   const r=verified.get(t.reservationId);return t.key&&terminal.has(t.state)&&r?.state===t.state&&(t.state!=='VERIFIED_SUBMITTED'||typeof r.receipt==='string'&&r.receipt&&r.receipt===t.receipt);
  }).sort((a,b)=>new Date(a.updatedAt)-new Date(b.updatedAt)).slice(0,max);
  if(!rows.length)return 0;
  for(const t of rows){
   const record={...t};
   // Immutable outcome has no use for the private draft or evidence snippets.
   delete record.draft;delete record.grounding;delete record.profileFingerprint;delete record.jobFingerprint;
   await this.archive.updateOne({_id:rowId(userId,t.key),userId},{$setOnInsert:{userId,task:record,archivedAt:new Date()}},{upsert:true});
  }
  const keys=rows.map(t=>t.key);
  const result=await this.accounts.updateOne({userId,revision:account.revision,$or:[{leaseUntil:{$exists:false}},{leaseUntil:{$lte:new Date()}}]},{$pull:{tasks:{key:{$in:keys},state:{$in:[...terminal]}}},$inc:{revision:1}});
  return result.modifiedCount?keys.length:0;
 }
}
module.exports={TaskArchive,loadArchivedTasks,merge,COLLECTION};
