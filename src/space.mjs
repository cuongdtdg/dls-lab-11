import {speed,alpha} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import {tables} from '../engine/core/scratch/DLS27-field-167/read.mjs'
import {flightLimit,route} from '../engine/core/scratch/DLS27-field-167/predict.mjs'
import {Q} from '../engine/index.mjs'
export const xy=p=>[p.x/Q,p.y/Q],dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
export const angle=(a,b)=>Math.atan2(a[0]-b[0],b[1]-a[1])*180/Math.PI
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
export const inside=([x,y])=>Math.abs(x)<38&&Math.abs(y)<57
export const point=(a,b,d)=>{const k=d/(dist(a,b)||1);return [a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k]}
// Angular width of the goal, separated from possession. No fitted scoring probability.
export function aperture([x,y],sign){
 const d=57-y*sign
 return d<=0?0:Math.atan2(8*d,x*x+d*d-16)/Math.PI
}
export function build(f){
 const tab=tables(f),us=f.players[f.selected].team,sign=f.sign[us]
 const people=[]
 for(const p of f.players){
  if(!p.active)continue
  const v=speed(p,8192),h=flightLimit(f,p)/Q
  const valid=v>0&&p.raw[3]>=40&&p.raw[3]<=99
  const r=new Float64Array(391),drift=new Float64Array(391)
  for(let j=0;j<=390;j++){
   const w=alpha(p.raw[3],j,tab)
   r[j]=(Math.trunc(w*v/16384)*j+16384)/Q
   drift[j]=Math.trunc((16384-w)*j/128)/128
  }
  const delay=p.delay,base=[delay,p.end[0]/Q,p.end[1]/Q,p.vel[0]/Q,p.vel[1]/Q]
  const h2=Math.max(delay,15),plan=route(p,h2)
  const last=plan?.at(-1),prev=plan?.at(-2)
  const keep=last&&prev&&delay<h2?[h2,last[0]/Q,last[1]/Q,(last[0]-prev[0])/Q,(last[1]-prev[1])/Q]:base
  const actor={id:p.id,p,own:p.team===us,xy:xy(p),h,v:v/Q,r,drift,base,keep,valid,delay,
    scheduled:p.c(0x961),task:p.task,contact:[p.u.readInt32LE(84)/Q,p.u.readInt32LE(88)/Q]}
  people.push(actor)
 }
 return {f,people,us,sign,me:people.find(x=>x.id===f.selected)}
}
// Use the engine's acceleration integral with the observed pose at the end of delay.
// Fixed target in Q. Binary search is a fast approximation to the first root.
export function reach(a,x,y,keep=false){
 if(!a.valid)return 391
 const b=keep?a.keep:a.base,dx=x-b[1],dy=y-b[2],vx=b[3],vy=b[4]
 let lo=-1,hi=391-b[0]
 while(hi-lo>1){
  const j=(lo+hi)>>1,m=a.drift[j],r=a.r[j],u=dx-vx*m,v=dy-vy*m
  if(u*u+v*v<=r*r)hi=j
  else lo=j
 }
 return Math.min(391,hi+b[0])
}
export function canAt(a,x,y,j,keep){
 const b=keep?a.keep:a.base,t=j-b[0]
 if(t<0||t>390||!a.valid)return false
 const m=a.drift[t],r=a.r[t],dx=x-b[1]-b[3]*m,dy=y-b[2]-b[4]*m
 return dx*dx+dy*dy<=r*r
}
export function control(s,[x,y],t=0,z=0,held=false,skip=-1){
 let us=391,them=391,u=null,v=null
 for(const a of s.people){
  if(a.id===skip||z>Math.max(a.h,4119/Q))continue
  let k=reach(a,x,y,held)
  if(a.scheduled&&a.scheduled<=55&&dist(a.contact,[x,y])<=.5)k=Math.min(k,a.scheduled)
  if(a.own&&k<us){u=a.id;us=k}
  if(!a.own&&k<them){v=a.id;them=k}
 }
 return {us,them,u,v,margin:Math.max(t,them)-Math.max(t,us),value:aperture([x,y],s.sign)}
}
export function grid(s,horizon=0){
 const cols=27,rows=18,values=[]
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const pos=[(j+.5)*76/rows-38,((i+.5)*114/cols-57)*s.sign]
  const a=control(s,pos,horizon),b=control(s,pos,horizon,0,true)
  values.push([a.margin,b.margin,+a.value.toFixed(5),a.u,a.v,a.us,a.them])
 }
 return {rows,cols,horizon,values}
}
export function lead(a,h){
 const [wait,x,y,vx,vy]=a.keep
 if(h<wait)return [a.xy[0]+(x-a.xy[0])*h/wait,a.xy[1]+(y-a.xy[1])*h/wait]
 return [x+vx*(h-wait),y+vy*(h-wait)]
}
export function spaceAfter(s,dest,t,receiver){
 const a=s.people.find(p=>p.id===receiver)
 const initial=aperture(dest,s.sign)
 let value=initial,exit=dest
 if(a)for(const turn of [-Math.PI/3,0,Math.PI/3]){
  const span=30,run=a.v*span
  const pos=[dest[0]+run*Math.sin(turn),dest[1]+s.sign*run*Math.cos(turn)]
  if(!inside(pos))continue
  const edge=control(s,pos,t+span)
  if(edge.them<=t+span)continue
  if(edge.value>value){exit=pos;value=edge.value}
 }
 return {exit,value,initial}
}
