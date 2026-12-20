import {angle,clamp,dist} from './space.mjs'
import {windowAt} from './territory.mjs'
import {Q,firstRisk} from '../engine/index.mjs'
import {command} from '../engine/core/scratch/DLS27-contact-167/model.mjs'
import {MAX_POWER} from './forward-state-14.mjs'
import {shotParams,shotBall,correct,free} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'

// Shared inverse of the nominal flight. The caller supplies its own
// release clock. Neither the source angle nor the previous power is reused.
export function nominalShot(p,origin,keeper,sign,target,ground,release){
 const deg=angle(origin.map(x=>x/Q),target)
 const theta=correct(p,origin,command(deg),keeper,sign).angle
 let best=null
 for(let n=1;n<=MAX_POWER;n++){
  const b=shotBall(origin,p,theta,shotParams(p,n,true),{size:p.u.readUInt16LE(120)})
  const line=free(b,ground)
  if(!line.gate||line.c[1]*sign<=0)continue
  const time=release(n)+(line.h??180)
  if(!best||time<best.time)best={family:'shot',target,deg,n,key:'A',time}
 }
 return best
}

export const goalMargin=c=>Math.min(4-Math.abs(c[0])/Q,(0x15554-c[2])/Q)
export const delta=(a,b)=>((a-b+540)%360+360)%360-180
export function launch(o){
 const [x,y,z]=o.vel
 return [...o.origin,x,y,z,Math.trunc(y/8),-Math.trunc(x/8),0,Math.trunc(Math.hypot(x,y,z))]
}
export function frame(s,o){
 if(o.kind!==2||o.vel[1]*s.sign<=0||Math.abs(o.origin[1])>=57*Q||Math.abs(o.origin[0])>=38*Q)return {ok:false}
 const b=launch(o),line=free(b,s.f.ground)
 if(!line.c)return {ok:false}
 const [x,y,z]=line.c.map(v=>v/Q),gap=goalMargin(line.c)
 return {x,y,z,gap,ok:line.gate&&gap>0&&y*s.sign>0&&!firstRisk(b,s.f.ground,line.h)}
}
// Inverse search in command space. The actual release point moves with the shooter.
export function shotSeeds(s,from){
 const d=dist(from,s.end)
 if(Math.hypot(Math.max(0,Math.abs(from[0])-4),from[1]-s.end[1])>=40)return []
 const p=s.me.p
 const at=p.has?[(p.x+16*p.vx)/Q,(p.y+16*p.vy)/Q]:from
 const w=windowAt(s,at,16),keeper=s.foes.find(a=>!a.p.slot)
 const far=keeper?.xy[0]>0?-1:1,n=clamp(Math.round(5+d*.27),5,17)
 // Aim inside the post by the transverse error of a four-degree miss.
 const inset=Math.max(0,4-.5-Math.tan(4*Math.PI/180)*d)
 const targets=[w.aim,far*inset,0,-far*inset,far*2.7,-far*2.7]
 const seeds=[]
 for(let i=0;i<4;i++)for(const [j,x] of targets.entries()){
  const dn=[0,5,-4,9][(i+j)%4]
  const aimPoint=[x,s.end[1]]
  seeds.push({key:'A',n:clamp(n+dn,3,29),deg:angle(at,aimPoint),aimPoint,intended:'shot'})
 }
 return seeds
}
export function correctShot(req,o,hit){
 if(req.refined||hit.x==null)return
 const at=o.origin.map(x=>x/Q)
 const e=delta(angle(at,req.aimPoint),angle(at,[hit.x,hit.y]))
 if(Math.abs(e)<360/16384)return
 return {...req,deg:delta(req.deg+e,0),refined:true}
}
// Four axial stress tests, not a probability or a guarantee at intermediate angles.
export function stressShot(s,z,probe,expired){
 const results=[]
 for(const [d,n] of [[-4,0],[4,0],[0,-1],[0,1]]){
  if(expired())break
  if(z.n+n<1||z.n+n>MAX_POWER)continue
  const o=probe({...z,deg:z.deg+d,n:z.n+n})
  const hit=frame(s,o)
  results.push({d,n,ok:hit.ok,gap:hit.gap,keeper:o.gk?.possible,core:o.gk?.narrow})
 }
 z.stress=results
 z.robust=results.length===4&&results.every(r=>r.ok)
 z.minGap=z.robust?Math.min(z.frameGap,...results.map(r=>r.gap)):null
 if(!z.robust)z.uncertain=true
}

// Use one eligibility test for tactical ordering and fast re-planning.
// Final DOWN separately checks the trajectory at the observed stick angle.
export function shotIssue(s,z,probe,incoming){
 stressShot(s,z,probe,()=>false)
 if(!z.robust&&(!z.nearGoal||incoming))return 'fragile-frame'
 if(z.gk&&(z.stress.every(x=>x.core)||z.yaw.reserve<0&&!z.nearGoal))return 'keeper-envelope'
 return null
}

// Test launch uncertainty separately from command tolerances. Angular margin
// is the unobstructed interval to the nearer post after predicted flight.
export function yawBudget(o,hit){
 const x=o.origin[0]/Q,y=Math.abs(hit.y-o.origin[1]/Q)
 const theta=t=>Math.atan2(t-x,y)*180/Math.PI
 const a=theta(hit.x),left=a-theta(-4),right=theta(4)-a
 const az=o.az*360/16384
 const room=Math.min(left,right)
 return {room,az,reserve:room-az,coverage:az>0?(Math.min(left,az)+Math.min(right,az))/(2*az):1}
}
