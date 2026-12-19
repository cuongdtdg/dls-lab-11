// Nominal contact mechanics for build 167. All angles except action.deg are
// in engine units. No post-contact observations or input devices.
import {Q,step,transition} from '../engine/index.mjs'
import {native,pos,forecastPose} from './forward-state-14.mjs'
import {command,rotate} from '../engine/core/scratch/DLS27-contact-167/model.mjs'
import {earlyDrop} from '../engine/core/scratch/DLS27-contact-167/chain-expire.mjs'
import {evaluate as wing} from '../engine/core/scratch/DLS27-contact-167/flow-context.mjs'
import {loft} from '../engine/core/scratch/DLS27-contact-167/flight.mjs'
import {pool,clips,type} from '../engine/core/scratch/DLS27-contact-167/air-model.mjs'
import {contact} from '../engine/core/scratch/DLS27-contact-167/air-contact.mjs'
import controls from '../engine/core/scratch/DLS27-contact-167/air-controls.json' with {type:'json'}
import {classify} from '../engine/core/scratch/DLS27-contact-167/prior-kind.mjs'
import {sin,spaceNow} from '../engine/core/scratch/DLS27-field-167/predict.mjs'
import {dispersion,capped,limits} from '../engine/core/scratch/DLS27-forecast-167/contact.mjs'
import {liftB,pass,shotBall,shotParams,wrap,inCone,correct} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import {interp,D2} from '../engine/core/scratch/DLS27-static-167/model.mjs'

const T=Math.trunc,keys=[...'ABC']
export const keyOf={shot:'A',groundPass:'B',loftPass:'C'}
export const activeKeys=s=>keys.filter(k=>s.queues[k].held||s.queues[k].left)
export function consume(s,key){
 const q=s.queues[key]
 s.queues[key]={...q,held:0,power:0,pressed:0,left:0}
}

// An input tick ages every key, even during a run or free flight. The
// observed charging prefix is counted once. Releasing does not imply contact.
export function inputTick(s,a,j){
 const key=a?.key,edges={},aim=Number.isFinite(a?.deg)?command(a.deg):-1
 if(key&&!a.buffered){
  const k=j-(a.charging?1:s.inputDelay)
  if(k<a.n-(a.prefix??0)) {
   if(k>=0)edges[key]={held:true,pressed:k===0&&!a.charging}
  }else if(k===a.n-(a.prefix??0))edges[key]={released:true}
 }
 s.queues=transition(s.queues,edges,aim).queues
 const p=s.players[s.selected]
 if(!key||!s.queues[key].left)return null
 if([5,9].includes(p.mode)){
  for(const k of keys)consume(s,k)
  return {cleared:'mode'}
 }
 if(!p.has&&(!p.delay||[1,4].includes(p.mode))){
  const eta=p.eta>0?p.eta-1:p.eta
  const d=earlyDrop(native(s),p,eta)
  if(d.clear){
   for(const k of keys)consume(s,k)
   return {cleared:'approach',eta,dist:d.dist}
  }
 }
 return {...s.queues[key],key}
}

const controlRows=Object.entries(controls).map(([id,row])=>({id:+id,raw:row[0]}))
// The CONTROL selector has other gates. Return a feasible height witness
// only, never a claim that the engine actually selected this animation.
export function controlWitness(p,z){
 const h=p.u.readUInt16LE(120)
 let best=null
 for(const {id,raw} of controlRows){
  const dz=z-Math.max(4119,T(T(raw*381/128)*h/128))
  if(dz< -4096||dz>6144||best&&Math.abs(dz)>=Math.abs(best.dz))continue
  best={id,dz}
 }
 return best&&{...best,...contact({...p,anim:best.id},z)}
}

function vector(origin,v,spin){
 return [...origin.slice(0,3),...v,...spin,T(Math.hypot(...v))]
}
function launchAt(s,p,q){
 const f=native(s),O=s.ball.slice(0,3),size=p.u.readUInt16LE(120)
 const n=q.power,key=q.key,sign=s.signs[p.team]
 const nearest=spaceNow(f,p)
 const shot=key==='A'&&inCone(O,q.aim,sign)&&
  Math.hypot(Math.max(0,Math.abs(O[0])-4*Q),O[1]-57*sign*Q)<40*Q
 const g=s.players[p.team?0:11]
 const par=shotParams(p,n,shot)
 const requested=key==='A'?par.v:key==='B'?liftB(n):interp(n,0,30,3471,20292)
 // The conventional pass model projects actors by 16 ticks. Here the
 // state is already at contact, so the extra lead must be zero.
 const b=key==='B'?pass(f,p.id,O,q.aim,liftB(n),s.assist,{tables:s.tab,lead:0}):null
 const cross=wing(f,p.id,key,n,q.aim,O,{special:shot,target:b?.id})
 const second=cross.second?pass(f,p.id,O,cross.geometry.aim,liftB(n),s.assist,{tables:s.tab,lead:0}):null
 const theta=second?.angle??cross.aim??b?.angle??(shot?correct(p,O,q.aim,[g.x,g.y],sign).angle:q.aim)
 const V=capped(p,q.aim,requested,O,shot,{size})
 const d=dispersion(p,{V,theta,origin:O,sign,type2:shot,nearest,size,
  incoming:s.ball[9],sequence:Math.min(30,s.flight?s.tick-s.flight.start:30)})
 const speed=d.reduced
 const raw=key==='C'?loft(theta,speed):key==='A'?
  shotBall(O,p,theta,{...par,v:speed},{size}).slice(3,6):
  [speed,0,T(speed*215/2048)]
 const angle=Math.round(8192*Math.atan2(raw[2],Math.hypot(raw[0],raw[1]))/Math.PI)
 const tilt=angle+T(d.rise/2),h=T(speed*sin(tilt+4096)/16384)
 const v=[T(T(sin(theta)/16)*h/1024),-T(T(sin(theta+4096)/16)*h/1024),T(speed*sin(tilt)/16384)]
 const family=pool(f,p,theta,v,s.ball)
 return {theta,v,family,assist:second?.id??b?.id??null,cross:cross.reason,
  shot,spread:{az:d.az,rise:d.rise,loss:d.loss},power:n,key}
}

// The catalog supplies k for a candidate. Opening time and the winner
// remain hypotheses. Re-evaluate the vertical gate at the actual due tick.
const clipTimes=[...new Set([...clips.values()].map(c=>c.k).filter(k=>k>0))].sort((a,b)=>a-b)
export function opening(s,p,q){
 if(q.aim<0||!q.power)return null
 const incoming=s.owner==null
 const times=incoming?[p.eta]:clipTimes
 let ball=s.ball
 let elapsed=0
 for(const k of times){
  if(k<1||k>=q.left)continue
  while(elapsed<k){ball=step(ball,s.ground);elapsed++}
  if(Math.abs(ball[0])>=38*Q||Math.abs(ball[1])>=57*Q)break
  const players=s.players.map(r=>r.active?forecastPose(r,k,
    incoming&&r.id===p.id&&r.role==='intercept'):r)
  const at={...s,players,tick:s.tick+k,ball}
  const probe=launchAt(at,players[p.id],q)
  for(const id of probe.family.ids){
   const clip=clips.get(id)
   if(clip.k<1||(incoming?clip.k>k:clip.k!==k))continue
   return {id,due:s.tick+k,start:s.tick+k-clip.k,packet:q,
    incoming,source:'catalog',group:'KICK'}
  }
 }
 return null
}

export function kick(s,p,pending,q){
 if(!q?.power||q.aim<0)return null
 const strike=launchAt(s,p,q),{family,v}=strike
 // Never silently swap a locked clip for a different height/tempo.
 if(!family.ids.includes(pending.id)||!contact({...p,anim:pending.id},s.ball[2]).gate)return null
 const size=p.u.readUInt16LE(120)
 const [x,y]=clips.get(pending.id).points[0]
 const radius=T(Math.hypot(x,y)*381/128*size/128)
 // Reduced XY envelope. The world-space root correction is not available.
 if(D2(p.x-s.ball[0],p.y-s.ball[1])>radius+16384)return null
 const fence=limits({...p,mode:11,anim:pending.id},s.ball.slice(3,6),v,size)
 const length=Math.hypot(...v)
 if(!length)return null
 const raw=fence&&!fence.verticalBranch?v.map(x=>T(x*fence.limited/length)):v
 const ball=vector(s.ball,raw,[T(raw[1]/8),-T(raw[0]/8),0])
 return {...strike,clip:pending.id,kind:type(pending.id),ball,code:classify(native(s),p.id,ball).code,
  limits:fence,aimError:wrap(strike.theta-q.aim),source:'predicted'}
}

// Deterministic sensitivity scenarios, not draws from a distribution. For a
// locked release use the recovered spin range. For prospective shots vary
// yaw independently, preserving the central elevation and launch speed.
export function releaseSet(s,p,r){
 const out=[r]
 if(r.spinRange&&!r.bypass){
  for(const z of r.spinRange){
   const v=rotate(r.raw,z,r.horizon)
   out.push({...r,velocity:v,ball:vector(r.ball,v,[...r.ball.slice(6,8),z]),sample:{spin:z}})
  }
 }else if(r.code===2&&r.spread?.az){
  const [x,y,z]=r.ball.slice(3,6)
  for(const a of [-r.spread.az,r.spread.az]){
   const u=sin(a),c=sin(a+4096)
   const v=[T((c*x-u*y)/16384),T((u*x+c*y)/16384),z]
   const ball=vector(r.ball,v,[T(v[1]/8),-T(v[0]/8),0])
   out.push({...r,ball,code:classify(native(s),p.id,ball).code,sample:{az:a}})
  }
 }
 return out
}

// Inverse proposals only. The full 3D contact and flight model still decides
// where the ball goes. C uses the recovered launch table, not a fixed slope.
const landing=new Map()
export function loftProposal(distance,ground){
 const key=ground.join(',')
 if(!landing.has(key)){
  const rows=[]
  for(let n=1;n<=30;n++){
   const v=loft(8192,interp(n,0,30,3471,20292))
   let b=vector([0,0,4119],v,[T(v[1]/8),0,0])
   const samples=[]
   do{
    b=step(b,ground)
    samples.push([b[1]/Q,b[2]/Q])
   }while(samples.length<180&&b[2]>4119)
   rows.push({n,length:pos(b)[1],ticks:samples.length,height:b[2]/Q,samples})
  }
  landing.set(key,rows)
 }
 return landing.get(key).reduce((a,b)=>Math.abs(distance-a.length)<=Math.abs(distance-b.length)?a:b)
}
