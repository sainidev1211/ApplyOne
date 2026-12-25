'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {entitlement,sameAccess}=require('../../src/agent/entitlement.js');
const start=new Date('2026-12-25T06:00:00Z'),expires=new Date(+start+86400000);
const row={id:'pass',billingPeriod:'DAY',startDate:start,expiresAt:expires,plans:[{slug:'premium',monthlyPrice:399,status:'ACTIVE',currency:'INR'}],captures:[{amount:16,billingPeriod:'DAY'}]};
const db=(r)=>({collection:()=>({aggregate:()=>({toArray:async()=>[r]})})});
test('an admin service restriction can downgrade paid access but cannot upgrade it',async()=>{
 const base=await entitlement(db(row),'user',start);assert.equal(base.planSlug,'premium');
 const down=await entitlement(db({...row,serviceTier:'professional'}),'user',start);assert.equal(down.allowed,true);assert.equal(down.planSlug,'professional');assert.equal(down.purchasedPlanSlug,'premium');assert.equal(down.limits.monthlyApplications,2);assert.equal(sameAccess(base,down),false);
 const up=await entitlement(db({...row,serviceTier:'elite'}),'user',start);assert.equal(up.planSlug,'premium');
 assert.equal((await entitlement(db({...row,serviceTier:'free'}),'user',start)).allowed,false);
 const paid=await entitlement(db({...row,serviceTier:'free'}),'user',start,{ignoreServiceTier:true});assert.equal(paid.allowed,true);assert.equal(paid.planSlug,'premium');
 assert.equal((await entitlement(db({...row,captures:[],serviceTier:'elite'}),'user',start)).allowed,false);
 assert.equal((await entitlement(db({...row,serviceTier:'professional'}),'user',expires)).allowed,false);
});
