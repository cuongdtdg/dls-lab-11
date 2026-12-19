import {Q} from '../engine/index.mjs'
import {angle,clamp,inside} from './space.mjs'

// The pitch limits are engine-space limits.  A margin is kept separate from
// the hard limits so the controller can brake before the next contact.
export const LIMITS={x:38,y:57}

const norm=(x,y)=>{
 const d=Math.hypot(x,y)
 return d? [x/d,y/d]:[0,0]
}

export function momentum(actor){
 const p=actor.p??actor
 return [p.vx/Q,p.vy/Q]
}

export function boundaryState(actor,from,margin=4){
 const [x,y]=from,v=momentum(actor)
 const nx=Math.abs(x)>=LIMITS.x-margin?Math.sign(x):0
 const ny=Math.abs(y)>=LIMITS.y-margin?Math.sign(y):0
 const n=norm(nx,ny)
 const edge=Math.min(LIMITS.x-Math.abs(x),LIMITS.y-Math.abs(y))
 return {normal:n,edge,velocity:v,outward:v[0]*n[0]+v[1]*n[1],near:n[0]!==0||n[1]!==0}
}

// Estimate the position envelope during a steering transition.  The engine's
// drift table is used when available, so this remains tied to the recovered
// acceleration model instead of a fixed player speed.
export function steeringEnvelope(actor,from,to,horizon=30){
 const state=boundaryState(actor,from),v=state.velocity
 const drift=actor.drift??actor.p?.drift
 let firstExit=null,minMargin=Infinity
 for(let t=1;t<=horizon;t++){
  const u=t/horizon
  const d=drift?.[t]??0
  const x=from[0]+(to[0]-from[0])*u+d*v[0]
  const y=from[1]+(to[1]-from[1])*u+d*v[1]
  const margin=Math.min(LIMITS.x-Math.abs(x),LIMITS.y-Math.abs(y))
  minMargin=Math.min(minMargin,margin)
  if(firstExit==null&&!inside([x,y]))firstExit=t
 }
 const projected=state.outward*horizon
 const braking=state.near&&state.outward>0&&projected>state.edge
 return {edge:state.edge,outward:state.outward,projected,minMargin,firstExit,braking,unsafe:firstExit!=null||braking,normal:state.normal,near:state.near}
}

// Convert a target into a direction that also cancels outward momentum.  The
// correction grows only when the projected momentum can consume the remaining
// boundary margin.  It is a steering direction, not a tactical decision.
export function boundaryAwareDirection(actor,from,to,horizon=30){
 const e=steeringEnvelope(actor,from,to,horizon)
 const targetEdge=Math.min(LIMITS.x-Math.abs(to[0]),LIMITS.y-Math.abs(to[1]))
 const targetOutward=e.near&&(to[0]-from[0])*e.normal[0]+(to[1]-from[1])*e.normal[1]>0
 const pressure=Math.max(0,e.projected-e.edge,targetOutward&&e.edge<4?e.edge-targetEdge:0)
 if(!e.near||pressure<=0)return {deg:angle(from,to),blend:0,envelope:e}
 const desired=norm(to[0]-from[0],to[1]-from[1]),n=e.normal
 const urgency=clamp(pressure/(e.edge+pressure+1e-6),0,1)
 const x=desired[0]*(1-urgency)-n[0]*urgency
 const y=desired[1]*(1-urgency)-n[1]*urgency
 const corrected=norm(x,y)
 e.braking=true
 return {deg:angle([0,0],corrected),blend:urgency,envelope:e}
}

export function applyBoundarySteering(s,rows,horizon=30){
 const actor=s.me
 const from=actor.xy
 for(const z of rows){
  if(!z.to||!['Dẫn bóng','Đón bóng','Khống chế'].includes(z.kind))continue
  const q=boundaryAwareDirection(actor,from,z.to,horizon)
  z.motion={boundary:q.envelope,blend:q.blend,originalDeg:z.deg,correctedDeg:q.deg}
  if(q.blend>0){
   z.deg=q.deg
   z.reason=q.envelope.braking?'Phanh trước biên':z.reason
   z.boundaryBrake=true
  }
 }
 return rows
}
