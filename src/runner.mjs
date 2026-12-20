import {Pilot} from './pilot.mjs'
import {defenseLimits} from './defense.mjs'
import {build} from './space.mjs'
import {prepare} from './territory.mjs'
import {decide} from './planner.mjs'
import {snapshot,Q} from '../engine/index.mjs'
import {view} from './view.mjs'
import {createIncrementalPlanner} from './incremental-planner-16.mjs'
import {goalIssue,sameObjective} from './strategy-gate.mjs'
import {controlIdentity} from './control-core.mjs'

const familyLabels=Object.freeze({
 shot:'Sút',groundPass:'Chuyền sệt',loftPass:'Chuyền bổng',carry:'Dẫn bóng',
 intercept:'Đón bóng',press:'Áp sát',cover:'Bọc lót',wait:'Chờ',queued:'Lệnh chờ'
})
const keyForFamily=family=>family==='shot'?'A':family==='groundPass'?'B':family==='loftPass'?'C':family==='press'?'B':undefined

export function tacticalChoice(action,value){
 const {family,receiver,target,marker,duration}=action
 const passive=family==='wait'||family==='queued'
 const secondary=family==='cover'&&action.support===true
 const key=passive?undefined:action.key??keyForFamily(family)
 const shot=family==='shot'
 return {kind:familyLabels[family]??family,family,key,n:passive?undefined:action.n,
  deg:passive?undefined:action.deg,receiver,to:target,marker,duration,
  shot,intended:shot?'shot':family==='loftPass'?'loft':family==='groundPass'?'feet':undefined,
  aimPoint:shot||receiver!=null?target:undefined,target:receiver,
  eta:action.arrive,passive,queuedKey:family==='queued'?action.key:undefined,
  variant:action.reason,reason:action.reason??'Phương án từ mô hình chuyển trạng thái',
  uncertain:true,interval:value,objective:family,intercept:family==='intercept',
  secondary,amount:family==='carry'?1:undefined}
}

export function rankedChoices(result){
 if(!result.action)return []
 const others=(result.root?.entries??[]).filter(e=>e.action!==result.action)
 return [tacticalChoice(result.action,result.value),
  ...others.slice(0,7).map(e=>tacticalChoice(e.action,e.value))]
}
function incrementalPlan(f,planner,at,identity,epoch,index,budget,supportSince){
 const start=performance.now()
 let defense
 if(f.ok&&f.ground&&f.phase===1&&!f.att&&f.owners.length===1){
  const s=prepare(build(f)),owner=s.foes.find(a=>a.p.has)
  if(owner)defense=defenseLimits(s,owner,supportSince)
 }
 const result=planner.plan(f,{maxExpansions:4,maxMs:budget-(performance.now()-start),defense})
 const choices=rankedChoices(result)
 const best=choices[0]
 const stage=['press','cover'].includes(best?.family)?'defend':
  ['intercept'].includes(best?.family)?'loose':best?.family==='queued'?'pending':
  !best||best.passive?'wait':f.owners[0]===f.selected?'carry':'incoming'
 const actor=f.players[f.selected]
 return {from:actor?[actor.x/Q,actor.y/Q]:null,tick:f.tick,id:f.selected,att:f.att,owner:f.owners[0]??null,stage,choices,best,
  ready:!!best&&!best.passive,ms:performance.now()-start,planner:'incremental',
  advisor:{mode:'incremental',defense,tier:result.tier,reusedRoot:result.reusedRoot,continuationHint:result.continuationHint,
   expansions:result.budget?.used,totalExpansions:result.budget?.totalExpansions,
   open:result.budget?.open,interval:result.value},
  strategy:{visited:result.budget?.totalExpansions??0,method:'incremental-anytime'},
  search:{tier:result.tier,interval:result.value,coverage:result.root?.entries?.length??0,
   open:result.budget?.open??0,reusedRoot:result.reusedRoot},
  intent:{phase:stage,why:best?.reason??'Chưa có phương án'},
  at,identity,epoch,index}
}

export function signature(p){
 const z=p.best
 return [p.tick,p.stage,p.id,z?.kind,z?.key,z?.deg,z?.amount,z?.n,z?.receiver,z?.marker,z?.helper,p.intent?.phase,p.intent?.since]
}
// Single ordered mailbox. The same method is used for live and trace replay.
export class Runner{
 constructor(){this.pilot=new Pilot();this.incremental=createIncrementalPlanner();this.mode='legacy';this.lastTick=null}
 resetMode(mode){
  if(this.mode===mode)return
  this.mode=mode;this.pilot.reset();this.incremental.reset();this.lastTick=null
 }
 consume({b,at,identity,epoch,show,commit,invalid,supportSince,index,planner='legacy',guidedMode=false,goal,generation,episode,budget=Infinity}){
  if(invalid||commit){
   if(this.epoch===epoch){
    if(invalid)this.pilot.invalidate(invalid)
    else this.pilot.commit(commit)
   }
   return
  }
  if(this.epoch!==epoch||this.episode!==episode){this.episode=episode;this.pilot.reset();this.incremental.reset();this.lastTick=null}
  this.epoch=epoch
  const f=snapshot(Buffer.from(b))
  const mode=planner==='incremental'?'incremental':'legacy'
  if(this.lastTick!=null&&f.tick<this.lastTick){this.pilot.reset();this.incremental.reset()}
  this.resetMode(mode)
  this.lastTick=f.tick
  if(mode==='incremental'){
   const result=incrementalPlan(f,this.incremental,at,controlIdentity(f),epoch,index,budget,supportSince)
   const {choices,...plan}=result
   const shortlist=choices.slice(0,6)
   const slate=choices.map(z=>({kind:z.kind,family:z.family,key:z.key,n:z.n,deg:z.deg,id:z.receiver,
    to:z.to,marker:z.marker,secondary:z.secondary,interval:z.interval,
    reason:z.reason,search:plan.search}))
   const output={...plan,choices:shortlist,at,identity:controlIdentity(f),epoch,index}
   return {plan:output,view:show?view(f,output):undefined,audit:[],slate}
  }
  if(guidedMode&&this.generation!==generation){
   this.pilot.intent=this.pilot.press=null
   this.generation=generation
  }
  const currentGoal=guidedMode&&!goalIssue(goal,f,epoch,generation,at)?goal:null
  if(this.guidance&&(!sameObjective(this.guidance,currentGoal)||goalIssue(this.guidance,f,epoch,generation,at))){
   this.pilot.intent=null
  }
  const full=decide(f,{pilot:this.pilot,epoch,supportSince,all:true,guidedMode,goal:currentGoal})
  this.guidance=full.guided?currentGoal:null
  const {audit,choices,...plan}=full
  const shortlist=[],kinds=new Set()
  for(const z of choices)if(!kinds.has(z.kind)&&shortlist.length<6){
   kinds.add(z.kind);shortlist.push(z)
  }
  const slate=choices.map(z=>({kind:z.kind,key:z.key,n:z.n,deg:z.deg,id:z.receiver,marker:z.marker,
   to:z.to,when:z.when,turn:z.space?.turnDebt,payoff:z.payoff,slack:z.slack,safe:z.safe,regret:z.regret,follow:z.follow?.id}))
  if(plan.field)delete plan.field.rows
  const result={...plan,choices:shortlist,at,identity:controlIdentity(f),epoch,index,generation,
   planner:guidedMode?'incremental':'legacy',source:plan.guided?'replanned':'fast',
   goal:currentGoal,declined:currentGoal&&!plan.guided?plan.declined??'stage-changed':undefined,advisor:currentGoal?.search}
  return {plan:result,view:show?view(f,result):undefined,audit,slate}
 }
}
