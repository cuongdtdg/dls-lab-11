// Frozen before collection. No replay lookup or future frame in this module.
import {forecast,field,type} from './air-model.mjs'
import {preButton,openingRisk} from './pad-risk.mjs'
import {packet} from './flow-model.mjs'
import {keeper} from './prior.mjs'
import {free} from '../DLS27-forecast-167/engine.mjs'
import {groups} from './load.mjs'
import {lockedKick} from './model.mjs'
const Q=32768,T=Math.trunc
export function state(f,id){
 const p=f.players[id]
 return {who:id,team:p.team,clip:p.anim,group:groups[p.anim],eta:p.eta,task:p.task,has:p.has,delay:p.delay,kind:p.c(0x960),rem:p.c(0x961),
  gesture:f.head.readInt32LE(25776),queue:Object.fromEntries([...'ABC'].map(k=>[k,packet(f,k)]))}
}
export function quick(f,id,{n,key,deg}){
 const s=state(f,id),R=n+2,p=f.players[id]
 const risk=preButton(f,id,R)
 const oncoming=!s.has&&s.task===4&&s.eta>=R+15&&s.eta<=R+105
 const when=oncoming?s.eta:R+15
 const near=Math.min(...f.players.filter(x=>x.active&&x.team!==p.team).map(x=>Math.hypot(p.x-x.x,p.y-x.y)/Q))
 return {tick:f.tick,id,key,n,deg,R,risk,near,when,oncoming,carry:s.queue[key].left>1,rem:s.rem,task:s.task}
}
export function handoff(f,id){
 const s=state(f,id)
 return s.has&&(s.group==='LOCO'||(s.group==='CONTROL'&&s.kind===2&&s.rem>0))
}
export function atOpening(f,id){
 const p=f.players[id],k=p.c(0x961)
 if(!k)return null
 const kick=groups[p.anim]==='KICK'
 return {due:f.tick+k,duel:openingRisk(f,id,k),launch:kick?lockedKick(p,f.ground):null}
}
export function follow(f,id,ball,lead){
 const sign=f.sign[f.players[id].team],path=field(f,ball,id,lead),gk=keeper(f,id,ball),line=free(ball,f.ground)
 const top=path.ranks[0],team=f.players[id].team
 const ally=path.ranks.find(x=>f.players[x.id].team===team),enemy=path.ranks.find(x=>f.players[x.id].team!==team)
 return {top:top?.id??null,eta:top?.k??null,three:path.ranks.slice(0,3).map(x=>x.id),ally:ally?.id,enemy:enemy?.id,
 margin:ally&&enemy?enemy.k-ally.k:null,progress:ally?sign*(ally.y-f.players[id].y)/Q:null,
 gate:line.gate&&ball[4]*sign>0,gk:gk.chosen?{possible:gk.possible,narrow:gk.narrow,j:gk.chosen.j,miss:gk.chosen.miss/Q}:null}
}
export function compare(f,id,a){
 const s=state(f,id)
 if(f.phase!==1||!f.ok||id!==f.selected||!f.players[id].active)throw Error('frame')
 const candidates=[a,...[...'BCA'].filter(k=>k!==a.key).map(key=>({...a,key})),{...a,n:a.n===8?16:8},{...a,deg:a.deg+25}]
 return {tick:f.tick,s,options:candidates.map(x=>{
  const pre=quick(f,id,x)
  const v=forecast(f,id,x.key,x.n,x.deg,s.has?'run':'fly')
  const [vx,vy,vz]=v.vel,ball=[...v.O,vx,vy,vz,T(vy/8),-T(vx/8),0,T(Math.hypot(vx,vy,vz))]
  const outcome=follow(f,id,ball,pre.when)
  return {...pre,aim:v.aim,vel:v.vel,origin:v.O,kind:v.expected,clip:v.air.ids[0],family:type(v.air.ids[0]),families:[...new Set(v.windows.map(w=>w[3]))],...outcome}
 })}
}
