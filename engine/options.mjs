// Fused execution of the pre-order baseline. Avoid repeated route, keeper and clip sweeps.
import {quick,follow} from './core/scratch/DLS27-contact-167/chain-model.mjs'
import {plan} from './core/scratch/DLS27-contact-167/model.mjs'
import {loft} from './core/scratch/DLS27-contact-167/flight.mjs'
import {sin,spaceNow,free} from './core/scratch/DLS27-field-167/predict.mjs'
import {tables} from './core/scratch/DLS27-field-167/read.mjs'
import {dispersion,capped} from './core/scratch/DLS27-forecast-167/contact.mjs'
import {pass,liftB,inCone} from './core/scratch/DLS27-forecast-167/engine.mjs'
import {cross} from './core/scratch/DLS27-contact-167/prior-cross.mjs'
import {classify} from './core/scratch/DLS27-contact-167/prior-kind.mjs'
import {keeper} from './core/scratch/DLS27-contact-167/prior.mjs'
import {free as goalLine} from './core/scratch/DLS27-forecast-167/engine.mjs'
import {pool,type} from './core/scratch/DLS27-contact-167/air-model.mjs'
import {evaluate as wing} from './core/scratch/DLS27-contact-167/flow-context.mjs'
const T=Math.trunc,Q=32768
export function context(f){
 return {frame:f,path:free(f,228).ball,tab:tables(f),nearest:spaceNow(f,f.players[f.selected])}
}
export function options(f,x,{detail=false,single=false,lite=false,shared,shift=0}={}){
 const id=f.selected,p=f.players[id],sign=f.sign[p.team],size=p.u.readUInt16LE(120)
 const {path,tab,nearest}=shared?.frame===f?shared:context(f)
 const choices=[x,...[...'BCA'].filter(k=>k!==x.key).map(key=>({...x,key})),{...x,n:x.n===8?16:8},{...x,deg:x.deg+25}]
 return (single?choices.slice(0,1):choices).map(({key,n,deg})=>{
  const pre=quick(f,id,{key,n,deg})
  const k=p.has?n+21:Math.min(220,Math.max(1,p.eta+shift))
  const incoming=lite&&pre.oncoming
  const at=incoming?{...f,ball:path[k]}:f
  if(incoming)pre.when=k
  const m=plan(at,id,key,n,deg,{lead:7,launchOnly:lite,tab,nearest})
  const origin=at.ball.slice(0,3),V=capped(p,m.a,m.v,origin,m.shot,{size})
  const d=dispersion(p,{V,theta:m.theta,origin,sign,type2:m.shot,nearest,size})
  const v=key==='C'?loft(m.theta,d.reduced):m.launch.slice(3,6)
  const theta=Math.round(8192*Math.atan2(v[2],Math.hypot(v[0],v[1]))/Math.PI)
  const vz=T(d.reduced*sin(theta+T(d.rise/2))/16384)
  const scale=Math.sqrt(Math.max(0,m.speed**2-vz*vz))/Math.hypot(m.launch[3],m.launch[4])
  if(!Number.isFinite(scale))throw RangeError('degenerate kick')
  const speed=Math.hypot(T(m.launch[3]*scale),T(m.launch[4]*scale))
  const projected=p.has?[p.x+p.vx*16,p.y+p.vy*16,path[k][2]]:path[incoming?k:Math.min(145,Math.max(16,k))].slice(0,3)
  const O=p.has?projected:path[k].slice(0,3)
  const special=inCone(projected,m.a,sign)&&Math.hypot(Math.max(0,Math.abs(projected[0])-4*Q),projected[1]-57*Q*sign)<40*Q
  const assist=key==='B'?pass(f,id,projected,m.a,liftB(n),2,{tables:tab}):null
  const c=cross(f,id,m.a,projected),aim=c&&!special&&assist?.id==null?c.aim:assist?.angle??m.theta
  const alt=wing(f,id,key,n,m.a,projected,{special,target:assist?.id})
  const launch=[...projected,T(speed*Math.sin(aim*Math.PI/8192)),T(-speed*Math.cos(aim*Math.PI/8192)),vz,...m.launch.slice(6)]
  const kind=classify(f,id,launch).code
  const h=Math.hypot(launch[3],launch[4]),vx=T(h*Math.sin(aim*Math.PI/8192)),vy=T(-h*Math.cos(aim*Math.PI/8192))
  const vel=[vx,vy,vz],ball=[...O,...vel,T(vy/8),-T(vx/8),0,T(Math.hypot(...vel))]
  if(lite){
   const shot=kind===2&&key==='A'
   return {...pre,aim,vel,origin:O,kind,az:d.az,rise:d.rise,gate:shot&&goalLine(ball,f.ground).gate&&vy*sign>0,
    gk:shot?keeper(f,id,ball):null,top:assist?.id,wing:alt}
  }
  const clip=pool(f,p,aim,vel,path[k]).ids[0]
  const families=new Set()
  if(detail)for(let j=Math.max(1,k-8);j<=k+8;j+=2)families.add(pool(f,p,aim,vel,path[j]).kind)
  return {...pre,aim,vel,origin:O,kind,clip,family:type(clip),families:detail?[...families]:undefined,
   ...follow(f,id,ball,pre.when),contactSample:k,assisted:assist?.id??null,wing:{aim:alt.aim,reason:alt.reason},
   assumptions:{powerAssist:1,projectedAssist:2,estimatedRise:d.rise,spin:0}}
 })
}
