import {route,arrival,free,flightLimit} from '../DLS27-field-167/predict.mjs'
import {tables} from '../DLS27-field-167/read.mjs'
import {groups} from './load.mjs'
import {rotate} from './model.mjs'
import {travel} from './flight.mjs'
const T=Math.trunc
// Only the current countdown is observable. Expiry cannot certify that the event wins.
export function threats(f,id){
 const src=f.players[id],wait=src.c(0x961)
 return f.players.filter(p=>p.active&&p.team!==src.team&&p.c(0x961)>0&&p.c(0x961)<=wait)
  .map(p=>({id:p.id,clip:groups[p.anim],wait:p.c(0x961),task:p.task,lead:wait-p.c(0x961)}))
}
export function releaseEstimate(f,id,key,k){
 const p=f.players[id],target=p.c(0x963),o=28+36*p.team
 const d=T(Math.hypot(f.head.readInt32LE(o)-k.O[0],f.head.readInt32LE(o+4)-k.O[1]))
 const s=T(Math.hypot(...k.v))
 const h=key==='C'?k.first-5:key==='B'?(target>10?30+T(s/267):travel(s,d,f.ground)):k.first
 const v=rotate(k.v,k.mid,h)
 return {h,d,s,ball:[...k.O,...v,p.w(0x9a0),p.w(0x9a4),k.mid,T(Math.hypot(...v))]}
}
export function race(f,id,ball,lead=0){
 const h={...f,ball},t=tables(f),path=free(h,240)
 const ranks=[]
 for(const p of f.players){
  if(p.id===id||!p.active)continue
  const q=lead?route(p,lead+p.delay):null
  const end=q?.at(-1),prev=q?.at(-2)
  const u=end&&prev?{...p,end:end.slice(0,2),vel:[end[0]-prev[0],end[1]-prev[1]]}:p
  const a=arrival(h,u,path,{tables:t,limit:flightLimit(f,p),locked:!lead})
  if(a)ranks.push({id:p.id,k:a.k,d:Math.hypot(a.xy[0]-p.x,a.xy[1]-p.y)})
 }
 return ranks.sort((a,b)=>a.k-b.k||a.d-b.d).slice(0,3)
}
