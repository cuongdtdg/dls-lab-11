import {aperture,dist,control,reach,lead,clamp,inside,point} from './space.mjs'
import {Q} from '../engine/index.mjs'
import {route} from '../engine/core/scratch/DLS27-field-167/predict.mjs'

// Quantities in pitch Q units and simulation ticks. This is an opportunity
// index, never a probability. Compare current orders and immediate reassignment.
export const horizon=105
export function prepare(s){
 s.friends=s.people.filter(a=>a.own)
 s.foes=s.people.filter(a=>!a.own)
 s.end=[0,s.sign*57]
 for(const a of s.people)a.course=route(a.p,45)
 return s
}
export function forecast(a,t){
 t=Math.round(clamp(t,0,45))
 const p=a.course?.[t-1]
 return p?[p[0]/Q,p[1]/Q]:lead(a,t)
}
// Goal mouth projected into the attacker's view. Union of defender shadows,
// rather than adding overlapping obstructions. Keeper evaluated in shot model.
export function windowAt(s,at,t=0,own=true,omit=-1){
 const sign=own?s.sign:-s.sign,dy=57-sign*at[1]
 if(dy<=0)return {width:0,gap:0,aim:0,open:0}
 const blocked=[]
 for(const a of own?s.foes:s.friends){
  if(!a.p.slot||a.id===omit)continue
  const pos=t?forecast(a,t):a.xy,d=(pos[1]-at[1])*sign
  if(d<=0||d>=dy)continue
  const x=at[0]+(pos[0]-at[0])*dy/d,r=.5*dy/d
  if(x+r> -4&&x-r<4)blocked.push([Math.max(-4,x-r),Math.min(4,x+r)])
 }
 blocked.sort((a,b)=>a[0]-b[0])
 let lo=-4,open=0,gap=0,aim=0
 for(const [l,r] of [...blocked,[4,4]]){
  if(l>lo){open+=l-lo;if(l-lo>gap){gap=l-lo;aim=(lo+l)/2}}
  lo=Math.max(lo,r)
 }
 return {width:aperture(at,sign),gap,aim,open}
}
export function threat(s,at,t=0,own=true,omit=-1){
 const w=windowAt(s,at,t,own,omit)
 // Geometric mean between point-blank angular value and visible aperture.
 // One ball-width of residual value for a screened position (possible pass).
 return w.width*Math.sqrt((w.open+.25)/8.25)
}
export function spaceMap(s,horizon){
 const cols=27,rows=18,values=[]
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const at=[(j+.5)*76/rows-38,((i+.5)*114/cols-57)*s.sign]
  const a=control(s,at,horizon),b=control(s,at,horizon,0,true)
  const v=threat(s,at,horizon),loss=threat(s,at,horizon,false)
  values.push([a.margin,b.margin,v,a.u,a.v,a.us,a.them,loss,v-loss])
 }
 return {rows,cols,horizon,values}
}
export function lines(s,from,to,t){
 const y=s.sign*from[1],end=s.sign*to[1]
 let n=0
 for(const a of s.foes)if(a.p.slot&&s.sign*a.xy[1]>y&&s.sign*forecast(a,t)[1]<end)n++
 return n
}
export function offside(s,at,t,origin){
 const ys=s.foes.map(a=>forecast(a,t)[1]*s.sign).sort((a,b)=>b-a)
 return at[1]*s.sign>Math.max(0,ys[1]??57,origin[1]*s.sign)
}
// Nominal release travel of a ground pass for the second ply only.
// Return slack of the weakest section, including the receiving player.
export function lane(actors,from,to,start,speed,omit=-1){
 const d=dist(from,to),eta=Math.ceil(d/speed)
 let margin=391,marker=null,cut=to
 for(let j=1;j<=5;j++){
  const pos=point(from,to,d*j/5)
  for(const a of actors){
   if(a.id===omit)continue
   const k=reach(a,...pos,true)-start-Math.ceil(eta*j/5)
   if(k<margin){margin=k;marker=a.id;cut=pos}
  }
 }
 return {margin,marker,cut,eta}
}
