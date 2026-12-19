import catalog from './prior-db.json' with {type:'json'}
import {route} from '../DLS27-field-167/predict.mjs'
import {step} from '../../dls-lab/src/physics.mjs'
import {plan} from './model.mjs'
import {elevation} from './vertical.mjs'
import {race} from './contest.mjs'
import {wrap,speed,free,heading} from '../DLS27-forecast-167/engine.mjs'
import {interp} from '../DLS27-static-167/model.mjs'
const Q=32768,T=Math.trunc
export function attribute58(f,id){
 const b=f.head.subarray(25608+256+512*id)
 return b[509]===167?b[508]:null
}
export function tag(p,v,incoming){
 const u=T(Math.hypot(...incoming)),s=T(Math.hypot(...v))
 const cos=s&&u?T(64*T(64*incoming.reduce((a,x,j)=>a+x*v[j],0)/s)/u):0
 const bonus=u&&s?interp(cos,-4096,4096,T(u/2),u):0
 return T((64*T(Math.max(0,s-bonus)*1024/p.u.readUInt16LE(120))+10680)/21360)
}
export function kickPool(p,angle,target,side,pose=p.angle,z=4119){
 const out=[]
 for(const c of catalog.kick){
  if(c.flags&0x428||target<c.tag-16||target>c.tag+24+T(12*z/65536))continue
  const delta=Math.abs(wrap(angle-c.angle-pose))
  const penalty=(side===1&&(c.flags&256)||side===0&&(c.flags&128))?589824:0
  const base=T(delta*1024/1365)**2+((c.tag-target)*128)**2+(c.flags&64?1048576:0)
  out.push({id:c.id,spin:c.spin,score:base+penalty,base})
 }
 const top=k=>out.slice().sort((x,y)=>x[k]-y[k]||x.id-y.id).slice(0,20).map(c=>c.id)
 const ids=top('score'),baseline=top('base')
 return {side,target,n:out.length,ids,baseline,spins:[...new Set(out.filter(c=>ids.includes(c.id)).map(c=>c.spin))]}
}
export function slotHeight(c,j,size){
 return Math.max(4119,T(c.points[j][2]*size/128))
}
export function keeper(f,id,ball){
 const g=f.players[id<11?11:0],size=g.u.readUInt16LE(120),sign=f.sign[f.players[id].team]
 let b=ball,closest=null,chosen=null
 for(let j=1;j<=130;j++){
  b=step(b,f.ground)
  const d=Math.hypot(b[0]-g.x,b[1]-g.y)
  if(!closest||closest.d>d)closest={j,d,z:b[2]}
  if(d<4*Q&&b[2]<4*Q){
   for(const c of catalog.save){
    if(j<c.k-4||b[9]>c.limit)continue
    for(let i=0;i<c.points.length;i++){
     const z=slotHeight(c,i,size),dz=b[2]-z
     if(dz< -4096||dz>16384)continue
     const [x,y]=c.points[i],radius=T(Math.hypot(x,y)*381/128*size/128)
     const miss=Math.max(0,d-radius)
     if(!chosen||miss<chosen.miss)chosen={id:c.id,i,j,miss,d,z,dz}
    }
   }
  }
  if(b[1]*sign>57*Q)break
 }
 const possible=!!chosen&&chosen.miss<=Q/2
 return {closest,chosen,possible,narrow:possible&&closest.d<=1.5*Q&&closest.z<=3*Q}
}
export function pressure(f,id,h){
 const p=f.players[id],a=route(p,h)
 let now=Infinity,near=Infinity,who,at,reachable=null
 for(const q of f.players){
  if(q.team===p.team||!q.active)continue
  const b=route(q,h),v=speed(q,8192)
  now=Math.min(now,Math.hypot(q.x-p.x,q.y-p.y))
  for(let j=1;j<=h;j++){
   const [x,y]=a?.[j-1]??[p.x+p.vx*Math.min(j,15),p.y+p.vy*Math.min(j,15)]
   const [xx,yy]=b?.[j-1]??[q.x+q.vx*Math.min(j,15),q.y+q.vy*Math.min(j,15)]
   const d=Math.hypot(xx-x,yy-y)
   if(d<near){near=d;who=q.id;at=j}
   if(v&&j>=q.delay&&Math.hypot(q.end[0]-x,q.end[1]-y)<1.5*Q+v*(j-q.delay)&&(!reachable||reachable.j>j))reachable={id:q.id,j}
  }
 }
 return {now:now/Q,near:near/Q,who,at,reachable}
}
export function prior(f,id,key,n,deg){
 const p=f.players[id],m=plan(f,id,key,n,deg,{lead:7}),z=elevation(f,id,key,n,deg)
 const old=m.launch,b=old.slice(),h=Math.sqrt(Math.max(0,m.speed**2-z.mid.z**2)),scale=h/Math.hypot(b[3],b[4])
 b[3]=T(b[3]*scale);b[4]=T(b[4]*scale);b[5]=z.mid.z;b[9]=T(Math.hypot(...b.slice(3,6)))
 const clip=kickPool(p,m.theta,tag(p,old.slice(3,6),f.ball.slice(3,6)),attribute58(f,id),p.angle,f.ball[2])
 const risk=pressure(f,id,m.h)
 const extra=key==='A'?{gk:keeper(f,id,b),gate:free(b,f.ground).gate}:{rank:race(f,id,b,m.h),original:race(f,id,old,m.h)}
 return {clip,risk,extra,m,z,ball:b,heading:heading(b[3],b[4])}
}
