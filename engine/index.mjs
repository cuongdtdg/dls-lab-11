// DLS build 167. Deterministic research API. Neither clocks nor replay IO.
import {snapshot,playable,adjacent,event} from './frames.mjs'
import {schedule} from './risk.mjs'
import {step,Q} from './core/dls-lab/src/physics.mjs'
import {free,arrival,flightLimit,route} from './core/scratch/DLS27-field-167/predict.mjs'
import {tables} from './core/scratch/DLS27-field-167/read.mjs'
import {predict,advance} from './core/scratch/DLS27-contact-167/chain.mjs'
import {readQueues,sequence} from './core/scratch/DLS27-contact-167/chain-input.mjs'
import {rotate,command} from './core/scratch/DLS27-contact-167/model.mjs'
import {groups} from './core/scratch/DLS27-contact-167/load.mjs'
import {follow} from './core/scratch/DLS27-contact-167/chain-model.mjs'
import {options} from './options.mjs'
import {firstRisk} from './geometry.mjs'
export {firstRisk,frameRisk} from './geometry.mjs'
export {branches} from './core/scratch/DLS27-contact-167/chain-path.mjs'
export {prefix,program} from './prefix.mjs'
export {snapshot,adjacent,step,Q,route,schedule}
export {advance} from './core/scratch/DLS27-contact-167/chain.mjs'
export {transition,readQueues,sequence} from './core/scratch/DLS27-contact-167/chain-input.mjs'
export {keeper} from './core/scratch/DLS27-contact-167/prior.mjs'
export {combine,strength} from './core/scratch/DLS27-contact-167/model.mjs'
export * as duel from './core/scratch/DLS27-forecast-167/duel.mjs'
export * as orders from './core/scratch/DLS27-reactions-167/model.mjs'
export * as press from './core/scratch/DLS27-reactions-167/pressure.mjs'
export {pool,type} from './core/scratch/DLS27-contact-167/air-model.mjs'
export {contact} from './core/scratch/DLS27-contact-167/air-contact.mjs'
export {resolve} from './release.mjs'

export function arrivalNow(f){
 if(!playable(f)||!f.ground||!['path','contact'].includes(f.tier))return null
 const n=f.head.readInt32LE(19352)
 if(n<1||n>389)return null
 const t=tables(f),path=free(f)
 path.n=Math.max(n,60)
 const ranks=[]
 for(const p of f.players)if(p.active){
  const a=arrival(f,p,path,{tables:t,fallback:true,limit:flightLimit(f,p)})
  if(a)ranks.push({id:p.id,...a,task:p.task})
 }
 return {heightState:[192,204].every(i=>f.head[i]===167)&&!!f.head.readInt32LE(216),
  ranks:ranks.sort((a,b)=>a.k-b.k||a.id-b.id)}
}
export function responders(f,src){
 const a=f.players.filter(p=>p.active&&p.id!==src&&p.eta>=0&&p.eta<390)
   .sort((a,b)=>a.eta-b.eta||a.id-b.id)
 const ids=a.filter(p=>p.task===4).map(p=>p.id)
 return {eta:a[0]?.id??null,role:ids[0]??null,ids}
}
// Candidate at t for a hypothesized set of accepted edges at t+1.
// The first ETA may differ from the reassigned one. Preserve both branches.
export function accepted(f,edges,angle=-1){
 if(!playable(f)||f.tier!=='contact'||!f.att||!f.ground)return null
 const p=f.players[f.selected],ordinary=advance(f,edges,angle)
 const cleared=Object.fromEntries(Object.entries(ordinary.queues).map(([k,q])=>
  [k,{...q,held:0,power:0,pressed:0,left:0}]))
 const reset=[5,9].includes(p.mode)
 const test=ordinary.approach&&(!p.delay||[1,4].includes(p.mode))&&ordinary.approach.dist>163840
 const eta=test?arrivalNow(f)?.ranks.find(q=>q.id===p.id)?.k:null
 const reason=reset?'mode':test&&(eta??p.eta)>=181?'distance':null
 return {ordinary,cleared,eta,reason,queues:reason?cleared:ordinary.queues}
}
export function* launches(r){
 for(let z=r.spinRange[0];z<=r.spinRange[1];z++){
  const v=r.bypass?r.raw:rotate(r.raw,z,r.horizon)
  yield [...r.ball.slice(0,3),...v,...r.ball.slice(6,8),z,Math.trunc(Math.hypot(...v))]
 }
}
export function corridor(r,ground,h){
 if(!Number.isInteger(h)||h<0||h>389||!ground)throw RangeError('horizon/ground')
 const boxes=Array.from({length:h+1},()=>({min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]}))
 for(let b of launches(r))for(let j=0;j<=h;j++){
  if(j)b=step(b,ground)
  for(let i=0;i<3;i++){
   const w=boxes[j]
   w.min[i]=Math.min(w.min[i],b[i]);w.max[i]=Math.max(w.max[i],b[i])
  }
 }
 return boxes
}
// Input times are accepted engine edges. No unconditional clearing or cancellation.
export function packetPlan(f,{key,n,deg,delay=2}){
 if(!['A','B','C'].includes(key)||!Number.isInteger(n)||n<1||n>30||
  !Number.isFinite(deg)||!Number.isInteger(delay)||delay<1||delay>105)throw RangeError('intent')
 const edges=Array.from({length:n+delay},(_,i)=>{
  const j=i+1-delay
  return j<0?{edges:{},angle:-1}:{edges:{[key]:j===n?{released:true}:{pressed:!j,held:true}},angle:command(deg)}
 })
 const trace=sequence(readQueues(f),edges)
 const armed=trace.findIndex((x,i)=>i>=delay-1&&x.queues[key].left>0)
 return {armed:armed<0?null:armed+1,release:n+delay,packet:trace.at(-1).queues[key]}
}
export function evaluate(f,intent,config={}){
 if(!playable(f))return {stage:'unavailable',reason:'phase-or-frame'}
 const result={tick:f.tick,tier:f.tier,id:f.selected,owners:f.owners,stage:'observe',groundKnown:!!f.ground}
 if(!f.ground)return result
 result.free=free(f,16).ball
 if(f.tier==='basic')return result
 if(!f.players.some(p=>p.active&&p.team===0)||!f.players.some(p=>p.active&&p.team===1))return result
 result.arrival=arrivalNow(f)
 result.routes=f.players.filter(p=>p.active).map(p=>({id:p.id,path:route(p,6)}))
 if(f.tier!=='contact')return result
 result.schedules=f.players.map(p=>schedule(f,p)).filter(Boolean)
 for(const q of result.schedules)if(q.release){
  q.continuation=follow(f,q.id,q.release.ball,q.k)
  q.frameRisk=firstRisk(q.release.ball,f.ground)
 }
 result.responders=responders(f,null)
 if(!f.att)return {...result,stage:'defend'}
 const context=predict(f,f.selected)
 result.stage=context.stage
 result.input=context.s
 result.approach=context.approach
 if(!intent||!['carry','incoming'].includes(context.stage))return result
 if(f.mask!==f.touch||f.owners.length>1)return {...result,blocked:'ambiguous'}
 if(intent.delay!=null&&intent.delay!==2)throw RangeError('use packetPlan for other delays')
 packetPlan(f,intent)
 result.options=options(f,intent,config).map(option=>{
  const packet=packetPlan(f,option)
  return {...option,packet,conditional:true,nominalContact:packet.armed==null?null:
    option.oncoming?option.when:packet.armed+15}
 })
 return result
}
// Changes are a cue to revise an existing prefix. No authority to send an input.
export class Timeline {
 reset(){this.last=null;this.session=null}
 push(f,session){
  if(session==null)throw Error('session required')
  const a=this.last,connected=session===this.session&&adjacent(a,f)
  this.session=session;this.last=playable(f)?f:null
  if(!connected)return {reset:true,changes:[]}
  const changes=[]
  if(a.selected!==f.selected)changes.push('selection')
  if(a.owners.join()!==f.owners.join())changes.push('ownership')
  if(a.att!==f.att)changes.push('possession-mode')
  if(f.tier==='contact'){
   if(event(a,f))changes.push('contact')
   const x=readQueues(a),y=readQueues(f)
   for(const k of 'ABC')if(x[k].held!==y[k].held||!!x[k].left!==!!y[k].left||x[k].aim!==y[k].aim)changes.push('input-'+k)
   for(const p of f.players)if(p.active){
    const q=a.players[p.id]
    if(p.task!==q.task)changes.push('task-'+p.id)
    if(p.c(0x961)!==Math.max(q.c(0x961)-1,0)||p.anim!==q.anim&&(p.c(0x961)||q.c(0x961)))changes.push('schedule-'+p.id)
    if(p.anim!==q.anim&&['FALL','STUMBLE','TACKLED'].includes(groups[p.anim]))changes.push('fall-'+p.id)
   }
  }
  return {reset:false,changes}
 }
}
