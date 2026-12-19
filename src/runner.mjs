import {Pilot} from './pilot.mjs'
import {decide} from './planner.mjs'
import {snapshot} from '../engine/index.mjs'
import {view} from './view.mjs'

export function signature(p){
 const z=p.best
 return [p.tick,p.stage,p.id,z?.kind,z?.key,z?.deg,z?.amount,z?.n,z?.receiver,z?.marker,z?.helper,p.intent?.phase,p.intent?.since]
}
// Single ordered mailbox. The same method is used for live and trace replay.
export class Runner{
 pilot=new Pilot()
 consume({b,at,identity,epoch,show,commit,invalid,supportSince,index}){
  if(invalid||commit){
   if(this.epoch===epoch){
    if(invalid)this.pilot.invalidate(invalid)
    else this.pilot.commit(commit)
   }
   return
  }
  this.epoch=epoch
  const f=snapshot(Buffer.from(b))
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
