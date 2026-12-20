import {Pilot} from './pilot.mjs'
import {decide} from './planner.mjs'
import {snapshot} from '../engine/index.mjs'
import {view} from './view.mjs'
import {createIncrementalPlanner} from './incremental-planner-16.mjs'
import {controlIdentity} from './control-core.mjs'

const familyLabels=Object.freeze({
 shot:'Sút',groundPass:'Chuyền sệt',loftPass:'Chuyền bổng',carry:'Dẫn bóng',
 intercept:'Đón bóng',press:'Áp sát',cover:'Bọc lót',wait:'Chờ',queued:'Lệnh chờ'
})
const keyForFamily=family=>family==='shot'?'A':family==='groundPass'?'B':family==='loftPass'?'C':family==='press'?'B':undefined

function tacticalChoice(action,result){
 const value=result?.oneStep??result?.value
 const family=action?.family
 const key=action?.key??keyForFamily(family)
 const lower=value?.lower,upper=value?.upper
 return {kind:familyLabels[family]??family??'Chưa xác định',family,key,n:action?.n,
  deg:action?.deg??0,receiver:action?.receiver,to:action?.target,
  reason:action?.reason??'Phương án từ mô hình chuyển trạng thái',
  safe:Number.isFinite(lower)?lower>=0:undefined,uncertain:true,
  margin:lower,regret:Number.isFinite(lower)&&Number.isFinite(upper)?upper-lower:undefined,
  payoff:Number.isFinite(lower)&&Number.isFinite(upper)?[lower,upper]:undefined,
  interval:Number.isFinite(lower)&&Number.isFinite(upper)?{lower,upper}:undefined,
  objective:family,proposal:action.proposal,intercept:family==='intercept',
  secondary:family==='cover',support:family==='cover',
  amount:action.family==='carry'?1:undefined}
}

function incrementalPlan(f,planner,at,identity,epoch,index){
 const result=planner.plan(f,{maxExpansions:4,maxMs:60})
 const rows=[]
 for(const item of result.root?.entries??[])
  if(item.action)rows.push(tacticalChoice(item.action,item.result))
 if(result.action&&!rows.some(row=>row.family===result.action.family&&row.deg===result.action.deg))
  rows.unshift(tacticalChoice(result.action,result))
 else if(result.action){
  const i=rows.findIndex(row=>row.family===result.action.family&&row.deg===result.action.deg)
  if(i>0)rows.unshift(...rows.splice(i,1))
 }
 const choices=rows.length?rows.slice(0,8):result.action?[tacticalChoice(result.action,result)]:[]
 const best=choices[0]
 const stage=['press','cover'].includes(best?.family)?'defend':
  ['intercept'].includes(best?.family)?'loose':best?.family==='queued'?'pending':
  best?.family==='carry'?'carry':best?'incoming':'wait'
 return {tick:f.tick,id:f.selected,att:f.att,owner:f.owners[0]??null,stage,choices,best,
  ready:!!best,ms:result.budget?.elapsedMs??0,planner:'incremental',
  advisor:{mode:'incremental',tier:result.tier,reusedRoot:result.reusedRoot,
   expansions:result.budget?.used,totalExpansions:result.budget?.totalExpansions,
   open:result.budget?.open,interval:result.value},
  strategy:{visited:result.budget?.totalExpansions??0,method:'incremental-anytime'},
  search:{tier:result.tier,coverage:result.root?.entries?.length??0,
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
 consume({b,at,identity,epoch,show,commit,invalid,supportSince,index,planner='legacy'}){
  if(invalid||commit){
   if(this.epoch===epoch){
    if(invalid)this.pilot.invalidate(invalid)
    else this.pilot.commit(commit)
   }
   return
  }
  this.epoch=epoch
  const f=snapshot(Buffer.from(b))
  const mode=planner==='incremental'?'incremental':'legacy'
  if(this.lastTick!=null&&f.tick<this.lastTick){this.pilot.reset();this.incremental.reset()}
  this.resetMode(mode)
  this.lastTick=f.tick
  if(mode==='incremental'){
   const result=incrementalPlan(f,this.incremental,at,controlIdentity(f),epoch,index)
   const {choices,...plan}=result
   const shortlist=choices.slice(0,6)
   const slate=choices.map(z=>({kind:z.kind,family:z.family,key:z.key,n:z.n,deg:z.deg,id:z.receiver,
    to:z.to,payoff:z.payoff,safe:z.safe,regret:z.regret,interval:z.interval,
    reason:z.reason,search:plan.search}))
   const output={...plan,choices:shortlist,at,identity:controlIdentity(f),epoch,index}
   return {plan:output,view:show?view(f,output):undefined,audit:[],slate}
  }
  const full=decide(f,{pilot:this.pilot,epoch,supportSince,all:true})
  const {audit,choices,...plan}=full
  const shortlist=[],kinds=new Set()
  for(const z of choices)if(!kinds.has(z.kind)&&shortlist.length<6){
   kinds.add(z.kind);shortlist.push(z)
  }
  const slate=choices.map(z=>({kind:z.kind,key:z.key,n:z.n,deg:z.deg,id:z.receiver,marker:z.marker,
   to:z.to,when:z.when,turn:z.space?.turnDebt,payoff:z.payoff,slack:z.slack,safe:z.safe,regret:z.regret,follow:z.follow?.id}))
  if(plan.field)delete plan.field.rows
  const result={...plan,choices:shortlist,at,identity,epoch,index}
  return {plan:result,view:show?view(f,result):undefined,audit,slate}
 }
}

