import {angle,clamp,dist} from './space.mjs'
import {windowAt} from './territory.mjs'
import {Q,firstRisk} from '../engine/index.mjs'
import {free} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'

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
  const o=probe({...z,deg:z.deg+d,n:z.n+n})
  const hit=frame(s,o)
  results.push({d,n,ok:hit.ok,gap:hit.gap,keeper:o.gk?.possible,core:o.gk?.narrow})
 }
 z.stress=results
 z.robust=results.length===4&&results.every(r=>r.ok)
 z.minGap=z.robust?Math.min(z.frameGap,...results.map(r=>r.gap)):null
 if(!z.robust)z.uncertain=true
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
