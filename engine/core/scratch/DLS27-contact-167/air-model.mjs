import fs from 'node:fs'
import catalog from './prior-db.json' with {type:'json'}
import {flightLimit,arrival,free,route} from '../DLS27-field-167/predict.mjs'
import {tables} from '../DLS27-field-167/read.mjs'
import {wrap} from '../DLS27-forecast-167/engine.mjs'
import {tag,attribute58} from './prior.mjs'
import {anticipate} from './flow-model.mjs'
import {movingWing} from './flow-context.mjs'
const Q=32768,T=Math.trunc
export const names=fs.readFileSync(new URL('../DLS27-doi-chieu-hoat-anh.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1).map(s=>s.split(',')[3])
export const clips=new Map(catalog.kick.map(c=>[c.id,c]))
export function type(id){
 const n=names[id]??''
 return /OVERHEAD|BICYCLE/.test(n)?'acro':/HEAD/.test(n)?'head':/VOLLEY/.test(n)?'volley':/CHEST/.test(n)?'chest':/^ANM_KICK/.test(n)?'other':'unresolved'
}
export const height=(p,c)=>Math.max(4119,T(c.points[0][2]*p.u.readUInt16LE(120)/128))
export function vertical(p,c,z,F=3){
 const delta=z-height(p,c)
 return (F&0x20000)!==0||delta>=-4096&&delta<=(4096|(F&8192))
}
export function pool(f,p,a,v,b,pose=p.angle){
 const side=attribute58(f,p.id),target=tag(p,v,b.slice(3,6)),z=b[2],list=[]
 for(const c of catalog.kick){
  if(c.flags&0x428||target<c.tag-16||target>c.tag+24+T(12*z/65536)||!vertical(p,c,z))continue
  const delta=Math.abs(wrap(a-c.angle-pose))
  const penalty=(side===1&&(c.flags&256)||side===0&&(c.flags&128))?589824:0
  const score=T(delta*1024/1365)**2+((c.tag-target)*128)**2+(c.flags&64?1048576:0)+penalty
  list.push({id:c.id,score})
 }
 list.sort((a,b)=>a.score-b.score||a.id-b.id)
 const ids=list.slice(0,5).map(c=>c.id)
 return {ids,kind:type(ids[0]),flag:ids.length?clips.get(ids[0]).flags&1:null,count:list.length,target}
}
export function field(f,ball,src,lead){
 const path=free({...f,ball},230),tab=tables(f),ranks=[]
 for(const p of f.players){
  if(!p.active||p.id===src)continue
  const pathP=lead?route(p,lead+p.delay):null,end=pathP?.at(-1),prev=pathP?.at(-2)
  const u=end&&prev?{...p,end:end.slice(0,2),vel:[end[0]-prev[0],end[1]-prev[1]]}:p
  const a=arrival({...f,ball},u,path,{tables:tab,limit:flightLimit(f,p),locked:!lead})
  if(!a||!path.ball[a.k])continue
  const [x,y,z]=path.ball[a.k]
  ranks.push({id:p.id,k:a.k,x,y,z,pose:p.angle,task:p.task,eta:p.eta})
 }
 return {ranks:ranks.sort((a,b)=>a.k-b.k||a.id-b.id),path}
}
export function forecast(f,id,key,n,deg,stage){
 const p=f.players[id],v=anticipate(f,id,key,n,deg),inAir=stage==='fly'
 const wing=stage==='deep'?movingWing(f,id,key,n,v):null
 const aim=wing?.aim??v.choice,k=inAir?Math.min(220,Math.max(1,p.eta)):n+21
 const vel=v.launch.slice(),speed=Math.hypot(...vel.slice(0,2))
 vel[0]=T(speed*Math.sin(aim*Math.PI/8192));vel[1]=T(-speed*Math.cos(aim*Math.PI/8192))
 const incoming=field(f,f.ball,-1,0)
 const ball=incoming.path.ball[k],O=wing?.O??(inAir?ball.slice(0,3):v.projected)
 const launch=[...O,...vel,T(vel[1]/8),-T(vel[0]/8),0,T(Math.hypot(...vel))]
 const path=field(f,launch,id,k)
 const own=path.ranks.find(r=>f.players[r.id].team===p.team),opp=path.ranks.find(r=>f.players[r.id].team!==p.team)
 const gap=own?(opp?.k??231)-own.k:null
 const first=path.ranks[0],target=first&&f.players[first.id]
 const chance=first&&target?.team===p.team?{id:first.id,depth:f.sign[p.team]*first.y/Q,x:first.x/Q,z:first.z/Q,margin:gap,goalDist:Math.hypot(first.x,first.y-f.sign[p.team]*57*Q)/Q}:null
 const danger=incoming.ranks.find(r=>f.players[r.id].team!==p.team)
 const ownEta=incoming.ranks.find(r=>r.id===id)
 const windows=[]
 for(let j=Math.max(1,k-8);j<=k+8;j+=2){
  const b=incoming.path.ball[j],c=pool(f,p,aim,vel,b)
  windows.push([j,b[2],c.flag,c.kind])
 }
 return {aim,O,vel,own,opp,gap,chance,next:first?.id,expected:v.code,baseline:v.top,
  eta:p.eta,etaCalc:ownEta?.k,danger:danger?.k,opponent:danger?.id,turn:v.turn,risk:v.risk.now,
  direct:v.direct,prior:v.choice,air:pool(f,p,aim,vel,ball),windows,
  direct2:inAir&&p.eta>n+5+16&&p.eta<=n+109&&!(p.u[81]&&p.u[80]===2)&&(!danger||danger.k>=p.eta)}
}
