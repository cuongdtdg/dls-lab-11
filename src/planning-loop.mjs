import {Worker} from 'node:worker_threads'
import {controlIdentity} from './control-core.mjs'
import {LatestMailbox,goalIssue,issueGoal,commandIssue,intentMs} from './strategy-gate.mjs'
import {readQueues} from '../engine/index.mjs'

const spawn=role=>new Worker(new URL('./worker.mjs',import.meta.url),{workerData:{role},execArgv:[]})

// Owns command lifetimes. Neither worker can touch the actuator.
export class PlanningLoop{
 constructor({planner,log,decision,dashboard,fatal,now=()=>performance.now(),create=spawn}){
  Object.assign(this,{planner,log,decision,dashboard,fatal,now})
  this.generation=0;this.episode=0
  this.lanes={}
  this.add('fast',create('fast'))
  if(planner==='incremental')this.add('strategy',create('strategy'))
 }
 add(role,worker){
  const box=new LatestMailbox(item=>{
   const {b,show,...input}=item
   if(role==='fast'){
    const g=this.goal
    if(g&&g.tick<=this.current.frame.tick&&g.at<=item.at&&!goalIssue(g,this.current.frame,item.epoch,item.generation,this.now()))input.goal=g
    input.guidedMode=this.planner==='incremental'
    input.planner='legacy'
    this.log('dispatch',{input})
   }else{
    input.planner='incremental'
    input.budget=Math.max(0,Math.min(60,item.at+intentMs-this.now()))
    this.log('strategy-dispatch',{input})
   }
   worker.postMessage({...input,b,show})
  })
  const lane=this.lanes[role]={box,worker}
  const fail=error=>{
   if(this.closed||lane.failed)return
   lane.failed=true
   if(role==='fast')return this.fatal(error.message)
   this.goal=null;box.clear();box.active=null
   this.log('strategy-error',{why:error.message,disabled:true})
  }
  worker.on('error',fail)
  worker.on('exit',code=>fail(Error(role+' worker exit '+code)))
  worker.on('message',r=>{
   if(this.closed||lane.failed)return
   if(r.feedbackError)return this.fatal(r.feedbackError)
   if(r.viewError){this.log('dashboard-error',{why:r.viewError});return}
   if(r.view){
    if(role==='fast'&&r.generation===this.generation)
     this.dashboard(r.view,lane.lastGate)
    return
   }
   const job=box.active
   if(!job||job.job!==r.job)return
   try{
    if(r.error){
     if(role==='fast')return this.fatal(r.error)
     this.goal=null;this.log('strategy-error',{why:r.error,job:r.job})
     return
    }
    const {plan}=r,t=this.now(),age=t-plan.at
    if(role==='strategy'){
     const candidate=issueGoal(plan,r.generation)
     const why=goalIssue(candidate,this.current?.frame,this.current?.diag.epoch,this.generation,t)
     if(r.generation===this.generation){
      if(this.goal)this.log('goal-end',{basis:this.goal.tick,tick:this.current.frame.tick,reason:why??'replaced'})
      this.goal=why?null:candidate
     }
     this.log('strategy-result',{job:r.job,index:plan.index,tick:plan.tick,age,why,
      generation:r.generation,accepted:!why,goal:candidate,best:plan.best,options:r.slate,advisor:plan.advisor,compute:plan.ms})
    }else{
     this.prune(t)
     const why=commandIssue(plan,this.current,t,this.generation,this.goal)
     if(!why){
      if(this.plan)this.log('plan-end',{index:this.plan.index,basis:this.plan.tick,tick:this.current.frame.tick,reason:'replaced'})
      this.plan=plan
     }
     lane.lastGate={accepted:!why,why,age,index:plan.index}
     this.decision(r,lane.lastGate)
    }
   }finally{if(!this.closed)box.complete(r.job)}
  })
 }
 invalidate(reason,reset=false){
  if(this.goal)this.log('goal-end',{reason,tick:this.current?.frame.tick,basis:this.goal.tick})
  if(this.plan)this.log('plan-end',{index:this.plan.index,basis:this.plan.tick,tick:this.current?.frame.tick,reason})
  this.generation++
  if(reset)this.episode++
  this.plan=this.goal=null
  for(const {box} of Object.values(this.lanes))box.clear()
 }
 observe(s,reset=false){
  const f=s.frame,p=f.players[f.selected],id=controlIdentity(f)
  this.buffered=f.att&&Object.values(readQueues(f)).some(q=>q.left||q.held)
  const domain=[s.diag.epoch,f.count,f.sign[p.team],f.phase,f.selected,+f.att,f.owners.join(','),p.task,+this.buffered].join('/')
  this.current={frame:f,diag:s.diag,ms:s.ms,identity:id}
  if(reset||domain!==this.domain)this.invalidate(reset?'discontinuity':'handoff',reset)
  if(reset||this.committed!==f.tick)this.committed=null
  this.domain=domain
  return this.prune(this.now())
 }
 prune(now){
  const {frame:f,diag}=this.current
  const why=this.goal&&goalIssue(this.goal,f,diag.epoch,this.generation,now)
  if(why){
   this.log('goal-end',{basis:this.goal.tick,tick:f.tick,reason:why})
   this.goal=null
  }
  if(this.plan){
   const reason=commandIssue(this.plan,this.current,now,this.generation,this.goal)
   if(reason){
    this.log('plan-end',{index:this.plan.index,basis:this.plan.tick,tick:f.tick,reason})
    this.plan=null
   }
  }
  return this.plan
 }
 submit(b,index,show,supportSince){
  const {frame,diag,ms,identity}=this.current
  // The sample that triggered DOWN still predates that edge.
  if(this.committed===frame.tick)return false
  const item={index,b,at:ms,epoch:diag.epoch,identity,supportSince,generation:this.generation,episode:this.episode}
  const slow=this.lanes.strategy
  if(slow&&!slow.failed){
   if(this.buffered){
    slow.box.clear()
    this.goal=null
   }else{
    const pending=slow.box.next
    if(slow.box.offer({...item,show:false}))this.log('strategy-skip',{tick:frame.tick,replaced:pending.index,by:index})
   }
  }
  const box=this.lanes.fast.box,pending=box.next
  const skipped=box.offer({...item,show})
  if(skipped)this.log('fast-skip',{tick:frame.tick,replaced:pending.index,by:index})
  return skipped
 }
 feedback(input){
  if(input.commit)this.committed=this.current.frame.tick
  this.invalidate(input.commit?'commit':'invalid')
  this.lanes.fast.worker.postMessage(input)
 }
 close(){
  this.closed=true
  return Promise.all(Object.values(this.lanes).map(l=>l.worker.terminate()))
 }
}
