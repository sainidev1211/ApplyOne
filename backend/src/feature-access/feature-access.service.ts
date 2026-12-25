import {Injectable,ForbiddenException} from '@nestjs/common';
import {InjectConnection} from '@nestjs/mongoose';
import {Connection} from 'mongoose';
import {entitlement} from '../agent/entitlement.js';
type LegacyFeature='resumeCredits'|'atsCredits'|'aiCredits'|'jobCredits';
const fields={resumeCredits:'remainingResumeCredits',atsCredits:'remainingAtsCredits',aiCredits:'remainingAiCredits',jobCredits:'remainingJobCredits'} as const;
@Injectable()
export class FeatureAccessService{
 constructor(@InjectConnection() private readonly connection:Connection){}
 async canAccessFeature(userId:string,feature:LegacyFeature){
  try{
   const access=await entitlement(this.connection,userId);
   const field=fields[feature];
   if(!access.allowed||!access.subscriptionId||!field)return {allowed:false,reason:'Current verified paid entitlement required for legacy AI credits',remainingCredits:0};
   const sub=await this.connection.collection('subscriptions').findOne({id:access.subscriptionId,userId,status:'ACTIVE',expiresAt:{$gt:new Date()}},{projection:{[field]:1}});
   const balance=sub?.[field];
   if(!Number.isSafeInteger(balance)||balance<=0)return {allowed:false,reason:'No provisioned legacy credits for this verified plan. Free résumé/ATS guidance and plan assistant remain available.',remainingCredits:0};
   return {allowed:true,reason:'Allowed',remainingCredits:balance,subscriptionId:access.subscriptionId};
  }catch{return {allowed:false,reason:'Access could not be verified',remainingCredits:0};}
 }
 async validateAndConsume(userId:string,feature:LegacyFeature,_reason:string){
  const check=await this.canAccessFeature(userId,feature),field=fields[feature];
  if(!check.allowed||!check.subscriptionId||!field)throw new ForbiddenException(check.reason);
  const write=await this.connection.collection('subscriptions').updateOne({id:check.subscriptionId,userId,status:'ACTIVE',expiresAt:{$gt:new Date()},[field]:{$gte:1}},{$inc:{[field]:-1}});
  if(write.modifiedCount!==1)throw new ForbiddenException('Entitlement or allowance changed');
  return {consumed:true};
 }
}
