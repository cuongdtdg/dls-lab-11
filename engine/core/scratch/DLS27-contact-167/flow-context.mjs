import {cross,direction} from './prior-cross.mjs'
import {wrap,pass,liftB} from '../DLS27-forecast-167/engine.mjs'
import {tables} from '../DLS27-field-167/read.mjs'
const T=Math.trunc,Q=32768
// Separate hypothesis for a moving player. Keep recipient uncertainty explicit.
export function movingWing(f,id,key,n,v){
 const p=f.players[id],h=n+21,O=[p.x+h*p.vx,p.y+h*p.vy,4119]
 const ctx=evaluate(f,id,key,n,v.a,O,{special:v.special,target:v.assist?.id})
 return {h,O,aim:ctx.aim??v.choice,withoutTarget:ctx.geometry?.aim}
}
// a64b80 for the pitch range. Only need exact values below the 15Q cutoff.
export function distanceBin(n){
 if(n>=0x3ff0000)return Infinity
 const tab=i=>Math.round(Math.sqrt(i)*256)
 if(n<4096)return tab(n)>>>8
 let s=11
 while(n<0xffc000){n*=4;s++}
 const i=n>>>14,r=(n>>>4)&1023
 return (tab(i)*(1024-r)+tab(i+1)*r+512)>>>s
}
// 86e6bc specialized to w3=Q, w4=4096. The two angular inequalities differ.
export function neighbor(f,id,a,[x,y]){
 let hit=null
 for(const q of f.players){
  if(!q.active||q.team!==f.players[id].team||q.id===id)continue
  const [u,v]=q.pred,score=1+T((u-x)/1024)**2+T((v-y)/1024)**2
  if(hit&&score>=hit.score)continue
  if(Math.abs(wrap(a-direction(u-x,v-y)))>=4096||
     Math.abs(wrap(a-direction(q.x-x,q.y-y)))>4096)continue
  hit={id:q.id,score,bin:distanceBin(score)}
 }
 return hit
}
export function evaluate(f,id,key,n,a,O,{special=false,target=null,blocked=false,allow=true}={}){
 const geometry=cross(f,id,a,O)
 const near=geometry?.conditional?neighbor(f,id,a,O):null
 const reason=!allow?'disabled':key==='A'&&special?'goal':key!=='A'&&target!=null?'target':
    key!=='A'&&blocked?'flag':!geometry?'geometry':near?.bin<480?'neighbor':null
 const second=reason===null&&key==='B'?pass(f,id,O,geometry.aim,liftB(n),2,{tables:tables(f)}):null
 return {geometry,near,reason,second:second&&{id:second.id,angle:second.angle},
   aim:reason===null?second?.angle??geometry.aim:null}
}
