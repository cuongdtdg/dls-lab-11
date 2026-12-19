import {sin,route,spaceNow} from '../DLS27-field-167/predict.mjs'
import {tables} from '../DLS27-field-167/read.mjs'
import {pass,liftB,shotParams,correct,inCone,shotBall,free,wrap,heading} from '../DLS27-forecast-167/engine.mjs'
import {capped,dispersion} from '../DLS27-forecast-167/contact.mjs'
import {interp as I} from '../DLS27-static-167/model.mjs'
import {step} from '../../dls-lab/src/physics.mjs'
import bend from './bend.json' with {type:'json'}
import curve from './match.json' with {type:'json'}
const Q=32768,T=Math.trunc,clamp=(x,l,h)=>Math.min(h,Math.max(l,x))
export const degError=(a,b)=>Math.abs(wrap(a-b))*360/16384
export const triple=(p,o)=>[p.w(o),p.w(o+4),p.w(o+8)]
export const command=deg=>Math.round(8192+deg*16384/360)&16383
export function strength(p,flag){
 if(p.mode===9&&p.s(0x80e)===10)return 4096
 if(flag===4)return p.slot===0?4096:1
 return p.mode===5?p.raw[1]>>1:p.raw[1]+(p.mode===14?p.raw[9]:0)
}
export function combine(first,next,scale=10){
 const d=first.strength-next.strength,z=first.strength+next.strength
 const score=clamp(z?T(((d*scale)<<12)/z):0,-4096,4096)
 const [a,b]=score<0?[next,first]:[first,next]
 return {id:a.id,code:a.code,score,interrupt:b.code<=6?b.id:null,v:a.v.map((x,i)=>T((7*x+b.v[i])/8))}
}
export function gain(speed,steps){
 const v=clamp(speed,5340,21092)-5340,t=clamp(steps,30,207)-30
 const i=T(v/267),j=t>>1,r=T(1024*(v%267)/267)
 const row=k=>T(((1024-r)*curve.values[90*i+k]+r*curve.values[90*(i+1)+k])/1024)
 return t%2?T((row(j)+row(j+1))/2):row(j)
}
export function rotate(v,spin,steps){
 const m=gain(T(Math.hypot(v[0],v[1])),steps),a=T(-spin*m/4096)
 const s=sin(a),c=sin(a+4096),k=T(67108864/c)
 const [x,y]=v.map(n=>T(n*k/4096))
 return [T((x*c-y*s)/16384),T((x*s+y*c)/16384),v[2]]
}
export function lockedKick(p,ground){
 const O=triple(p,0x988),v=triple(p,0x994),spin=triple(p,0x9a0)
 const mid=spin[2]+1536*bend[p.anim]
 let b=[...O,...v,...spin,T(Math.hypot(...v))],t=180
 for(let j=1;j<=180;j++){
  b=step(b,ground)
  if(Math.abs(b[1])>=57*Q||b[2]<4120){t=j;break}
 }
 const variants=[-128,0,127].map(x=>rotate(v,mid+x,t))
 return {O,v,mid,t,first:t,variants}
}
export function kickRange(p,ground,h){
 const k=lockedKick(p,ground)
 if(h!=null){
  k.t=h
  k.variants=[-128,0,127].map(x=>rotate(k.v,k.mid+x,h))
 }
 const flight=Array.from({length:256},(_,j)=>rotate(k.v,k.mid+j-128,k.t))
 return {...k,range:[0,1,2].map(j=>[Math.min(...flight.map(v=>v[j])),Math.max(...flight.map(v=>v[j]))])}
}
// Pure forecast from current frame and intent, no access to future samples.
export function plan(f,id,key,n,deg,{lead=0,assist=1,launchOnly=false,tab,nearest}={}){
 const p=f.players[id],a=command(deg),g=f.players[p.team?0:11],sign=f.sign[p.team]
 const size=p.u.readUInt16LE(120)
 const O=f.ball.slice(0,3),h=lead+n+16
 const dist=Math.hypot(Math.max(0,Math.abs(O[0])-4*Q),O[1]-sign*57*Q)
 const shot=key==='A'&&inCone(O,a,sign)&&dist<40*Q
 const par=shotParams(p,n,shot),v=key==='A'?par.v:key==='B'?liftB(n):I(n,0,30,3471,20292)
 const ctrl=key==='B'?pass(f,id,O,a,v,assist,{tables:tab??tables(f)}):null
 const theta=shot?correct(p,O,a,[g.x,g.y],sign).angle:ctrl?.angle??a
 const cap=capped(p,a,v,O,shot,{size})
 const noise=dispersion(p,{V:cap,theta,origin:O,sign,type2:shot,nearest:nearest??spaceNow(f,p),size})
 const speed=noise.reduced
 const angle=theta*Math.PI/8192
 const vz=key==='C'?T(speed*.44):T(speed*215/2048)
 const u=T(Math.sqrt(Math.max(0,speed*speed-vz*vz)))
 const vx=T(u*Math.sin(angle)),vy=T(-u*Math.cos(angle))
 const launch=key==='A'?shotBall(O,p,theta,{...par,v:speed},{size}):[...O,vx,vy,vz,T(vy/8),-T(vx/8),0,speed]
 if(launchOnly)return {a,v,theta,speed,launch,shot}
 const gate=key==='A'?free(launch,f.ground):null
 const opponents=f.players.filter(q=>q.active&&q.team!==p.team)
 const cone=f.players.filter(q=>q.active&&q.team===p.team&&q.id!==id).map(q=>{
  const future=route(q,Math.min(30,h))?.at(-1)??[q.x,q.y]
  const error=degError(a,heading(future[0]-O[0],future[1]-O[1]))
  return {id:q.id,error}
 }).sort((l,r)=>l.error-r.error)
 return {a,n,theta,src:id,h,v,speed,launch,dist:dist/Q,nearest:Math.min(...opponents.map(q=>Math.hypot(q.x-p.x,q.y-p.y)/Q)),gate,
   intended:ctrl?.id??cone[0]?.id,cone:cone[0]?.id,shot,assist:ctrl?.offset}
}
