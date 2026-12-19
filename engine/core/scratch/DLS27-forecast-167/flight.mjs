// First search only (86c904..86cb28). Delayed pose endpoint is estimated.
import {step,Q} from '../../dls-lab/src/physics.mjs'
import {alpha,attr,speed} from './engine.mjs'
import {interp as I,D2} from '../DLS27-static-167/model.mjs'
const T=Math.trunc
export function height(p,f,{size=1024,special=false,keeper=p.slot===0}={}){
 const u=size*64
 const extra=attr(p,p.raw[11],12746,18500)
 if(keeper&&Math.abs(p.x)<22*Q&&Math.abs(p.y)>39*Q)return T(4992*u/4096)+extra
 let limit=Math.min(38*Q-Math.abs(p.x),57*Q-Math.abs(p.y))
 for(const q of f.players)if(q.active&&p.team!==q.team)
   limit=Math.min(limit,1024*T(Math.hypot((p.x-q.x)>>10,(p.y-q.y)>>10)))
 return I(limit,5*Q,10*Q,u+(special?extra:0),T(u/4))
}
export function candidates(f,{horizon=120,tables,selected=false,delay=true}={}){
 const balls=[f.ball]
 let start=1
 for(let i=0;i<=horizon;i++){
   if(i)balls.push(step(balls[i-1],f.ground))
   if(balls[i][9]>12549)start=i+1
 }
 const picks=[]
 for(const p of f.players){
   if(!p.active||p.mode===9||p.special||p.raw[3]<40||p.raw[3]>99)continue
   const z=height(p,f,{special:selected&&p.id===f.selected})
   const u=speed(p,8192),den=T(3*(u+f.ball[9])/2)
   const wait=delay?p.delay:0
   let k=Math.max(start,wait)
   while(k<horizon){
     const b=balls[k]
     if(b[2]>z){k++;continue}
     const t=Math.min(390,k-wait),w=alpha(p.raw[3],t,tables),m=T((16384-w)*t/128)
     const d=D2(b[0]-p.x-p.vx*wait-T(p.vx*m/128),b[1]-p.y-p.vy*wait-T(p.vy*m/128))
     const margin=T(w*u/16384)*t-d
     if(margin>=-16384){
       picks.push({id:p.id,k,wait,z,d:D2(b[0]-p.x,b[1]-p.y),xyz:b.slice(0,3)})
       break
     }
     k+=T((den-16385-margin)/den)
   }
 }
 return {start,picks:picks.sort((a,b)=>a.k-b.k||a.d-b.d||a.id-b.id)}
}
