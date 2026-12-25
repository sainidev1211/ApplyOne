'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {AgentService}=require('../../dist/src/agent/agent.module.js');
const {summarizeAgentTasks}=require('../../src/agent/dashboard-activity.js');
const fakeJob={id:'3cd5b53a-bc6d-453f-8cd3-2b1bd9ffc001',title:'Software Intern',company:{name:'Fixture'},sourceName:'LEVER',applyUrl:'https://jobs.lever.co/fixture/3cd5b53a-bc6d-453f-8cd3-2b1bd9ffc001',location:'India'};
const get=(obj,path)=>path.split('.').reduce((o,k)=>o?.[k],obj);
const set=(obj,path,value)=>{const parts=path.split('.');const tail=parts.pop();const target=parts.reduce((o,k)=>o[k],obj);target[tail]=structuredClone(value);};
function fixture(){
 const docs=new Map();
 const accounts={createIndex:async()=>{},findOne:async(q)=>docs.has(q.userId)?structuredClone(docs.get(q.userId)):null,updateOne:async(q,update,options)=>{
  let doc=docs.get(q.userId);
  if(!doc&&options?.upsert){doc=structuredClone(update.$setOnInsert);docs.set(q.userId,doc);return{matchedCount:0,upsertedCount:1};}
  if(!doc||Object.entries(q).some(([k,v])=>get(doc,k)!==v))return {matchedCount:0,modifiedCount:0};
  for(const[k,v]of Object.entries(update.$set||{}))set(doc,k,v);
  for(const[k,v]of Object.entries(update.$push||{}))get(doc,k).push(structuredClone(v));
  for(const[k,v]of Object.entries(update.$inc||{}))set(doc,k,(get(doc,k)||0)+v);
  return{matchedCount:1,modifiedCount:1};
 }};
 const users={findOne:async(q)=>q._id==='owner'||q._id==='other'?{_id:q._id,dashboardData:{applications:[]}}:null};
 const prisma={job:{findUnique:async({where})=>where.id===fakeJob.id?fakeJob:null}};
 return{service:new AgentService({collection:name=>name==='application_agent_terminal_history'?{find:()=>({sort(){return this},limit(){return this},toArray:async()=>[]})}:name==='users'?users:accounts},prisma,{}),docs};
}
test('durable manual service isolates owner and resolves concurrent repeat atomically',async()=>{
 const{service,docs}=fixture(),body={confirmed:true,jobId:fakeJob.id,notes:'Fixture',receipt:'Fixture ref'};
 await Promise.all([service.recordManual('owner',body),service.recordManual('owner',body)]);
 assert.equal(docs.get('owner').tasks.length,1);assert.equal(docs.get('owner').settings.enabled,false);
 const key=docs.get('owner').tasks[0].key;
 await assert.rejects(()=>service.updateManual('other',key,{status:'INTERVIEW',confirmed:true}),/not found/i);
 await service.recordManual('other',{...body,receipt:''});
 await service.updateManual('owner',key,{status:'INTERVIEW',confirmed:true});
 assert.equal(docs.get('owner').tasks[0].manualStatus,'INTERVIEW');assert.equal(docs.get('other').tasks[0].manualStatus,'SUBMITTED');
 const durable=await service.get('owner');assert.equal(durable.tasks[0].apiAvailable,false);
 const summary=summarizeAgentTasks(durable.tasks);assert.equal(summary.manual,1);assert.equal(summary.verified,0);
 docs.get('owner').tasks[0].state='UNCERTAIN';
 await assert.rejects(()=>service.recordManual('owner',body),/cannot be overwritten/);
});
