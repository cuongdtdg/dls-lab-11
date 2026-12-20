import {LIMITS} from '../adapter/continuous.mjs'
import {REVIEW} from './forward-state-14.mjs'

// REVIEW is the model's next response review, not an actuator lease.
export const intentMs=REVIEW*1000/60
export function issueGoal(plan,generation){
 const z=plan?.best
 if(!z||['queued','wait'].includes(z.family))return null
 const ticks=Math.min(REVIEW,z.duration??REVIEW,z.eta??REVIEW)
 return {generation,epoch:plan.epoch,tick:plan.tick,at:plan.at,index:plan.index,
  until:plan.tick+ticks,deadline:plan.at+ticks*1000/60,actor:plan.id,owner:plan.owner,
  att:plan.att,family:z.family,receiver:z.receiver,marker:z.marker,support:!!z.secondary,
  origin:plan.from?.slice(),variant:z.variant,point:z.to?.slice(),interval:z.interval,search:plan.advisor}
}
export function goalIssue(goal,frame,epoch,generation,now){
 if(!goal)return 'empty'
 if(!frame?.ok||!Number.isSafeInteger(frame.tick)||frame.phase!==1||goal.generation!==generation||epoch!==goal.epoch||
    goal.actor!==frame.selected||goal.att!==frame.att||frame.owners.length>1||
    goal.owner!==(frame.owners[0]??null))return 'context'
 if(!Number.isFinite(now)||!Number.isFinite(goal.at)||!Number.isFinite(goal.deadline)||
    !Number.isSafeInteger(goal.tick)||!Number.isSafeInteger(goal.until)||
    now<goal.at||now>=goal.deadline||frame.tick<goal.tick||frame.tick>=goal.until)return 'expired'
 return null
}

export function sameObjective(a,b){
 if(!a||!b||a.family!==b.family)return false
 if(a.family==='shot')return Math.sign(a.point?.[0])===Math.sign(b.point?.[0])
 if(a.family==='carry'&&a.point&&b.point&&a.origin&&b.origin){
  const dot=a.point.reduce((sum,x,i)=>sum+(x-a.origin[i])*(b.point[i]-b.origin[i]),0)
  if(!(dot>0))return false
 }
 return a.variant===b.variant&&a.receiver===b.receiver&&a.marker===b.marker&&a.support===b.support
}
export function commandIssue(plan,s,now,generation,goal){
 if(!Number.isFinite(plan?.best?.deg)||!Number.isFinite(plan.at)||!Number.isFinite(now)||plan.at>now)return 'invalid'
 if(now-plan.at>LIMITS.age)return 'expired'
 if(!s||!s.frame?.ok||s.frame.phase!==1||s.frame.owners.length>1||plan.generation!==generation||plan.epoch!==s.diag.epoch||
    plan.identity!==s.identity||plan.at>s.ms||!Number.isSafeInteger(plan.tick)||
    plan.tick>s.frame.tick||s.frame.tick-plan.tick>4)return 'context'
 if(plan.best.latest!=null&&s.frame.tick>plan.best.latest)return 'contact-deadline'
 if(plan.guided&&goalIssue(plan.goal,s.frame,s.diag.epoch,generation,now))return 'goal-ended'
 if(plan.guided&&!sameObjective(plan.goal,goal))return 'superseded'
 return null
}

// One slot in flight and one replaceable pending snapshot per thread.
// Invalidation drops pending data, never frees a thread that is still busy.
export class LatestMailbox{
 constructor(send){this.send=send;this.serial=0;this.active=null;this.next=null}
 offer(item){
  if(this.active){
   const replaced=!!this.next
   this.next={...item,show:!!(item.show||this.next?.show)}
   return replaced
  }
  this.start(item)
  return false
 }
 start(item){
  this.active={...item,job:++this.serial}
  this.send(this.active)
 }
 complete(job){
  if(!this.active||this.active.job!==job)return false
  this.active=null
  const item=this.next
  this.next=null
  if(item)this.start(item)
  return true
 }
 clear(){this.next=null}
}
