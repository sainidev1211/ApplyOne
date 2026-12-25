'use strict';
const {createHash}=require('node:crypto');
// In-flight sharing only. No rows or personal search inputs are retained after completion.
// Public data only; callers must include all filters and current source freshness in key.
class PublicQueryCoalescer {
  constructor(limit=64){this.limit=limit;this.pending=new Map();}
  get(identity, task){
    const key=createHash('sha256').update(JSON.stringify(identity)).digest('hex');
    const active=this.pending.get(key);
    if(active)return active;
    if(this.pending.size>=this.limit)return Promise.resolve().then(task);
    const promise=Promise.resolve().then(task);
    this.pending.set(key,promise);
    const finish=()=>{if(this.pending.get(key)===promise)this.pending.delete(key);};
    promise.then(finish,finish);
    return promise;
  }
}
module.exports={PublicQueryCoalescer};
