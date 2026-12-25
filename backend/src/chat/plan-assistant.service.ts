import {Injectable,ForbiddenException} from '@nestjs/common';
import {AgentService} from '../agent/agent.module.js';
import {accessView,answer,lastUserMessage} from './plan-assistant.js';
@Injectable()
export class PlanAssistantService{
 constructor(private readonly agent:AgentService){}
 private candidate(user:{id:string;role:string}){if(user?.role!=='USER'||!user.id)throw new ForbiddenException('Candidate account required.');return user.id;}
 async access(user:{id:string;role:string}){const id=this.candidate(user);return accessView(await this.agent.getEntitlement(id),true);}
 async reply(user:{id:string;role:string},body:any){
  const id=this.candidate(user),text=lastUserMessage(body),access=await this.agent.getEntitlement(id),view=accessView(access,true);
  let progress=null,control=null;
  if(/my (?:results|progress|applications|jobs|attempts|history|status|plan|subscription)|remaining|quota|status|verified submissions|automat|apply for me|submit for me|agent/i.test(text)){
   try{const cfg=await this.agent.getControl();control={paused:cfg.paused,dryRun:cfg.dryRun,ready:cfg.liveAllowed&&!cfg.dryRun&&!cfg.paused};
    const state=await this.agent.get(id),usage=state.workflow?.usage;
    if(access.allowed&&usage)progress={prepared:state.todayPrepared,attempted:usage.monthlyAttempted,verified:usage.monthlyVerified,remaining:Math.max(0,usage.monthlyLimit-usage.monthlyAttempted-usage.monthlyReserved),period:access.billingPeriod==='DAY'?'24-hour pass':'month'};
    else if(state.lastDayPass)progress={prepared:state.lastDayPass.prepared,attempted:state.lastDayPass.attempted,verified:state.lastDayPass.verified,period:'last 24-hour pass'};
   }catch{/* An unavailable status is never presented as zero or confirmed. */}
  }
  return answer(text,view,progress,control);
 }
}
