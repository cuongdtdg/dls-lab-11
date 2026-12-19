import {attr,wrap} from './engine.mjs'
import {interp as I,D2} from '../DLS27-static-167/model.mjs'
import {Q,step} from '../../dls-lab/src/physics.mjs'
import {readFileSync} from 'node:fs'
const T=Math.trunc
const db=readFileSync(new URL('../DLS27-doi-chieu-hoat-anh.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1).map(s=>s.split(','))
export const forecast=(f,h)=>{let b=f.ball;for(let i=0;i<h;i++)b=step(b,f.ground);return b}
const interp=(x,l,h,a,b)=>l<h?I(x,l,h,a,b):I(x,h,l,b,a)
export function capped(p,angle,V,O,special,{pose=p.angle,size=1024}={}){
 const raw=p.raw[special?7:6],base=special?attr(p,raw,18690,21894):21093
 const u=I(Math.abs(wrap(angle-pose)),1365,6827,4096,4*attr(p,raw,870,922))
 const w=T(u*I(O[2],8*size,64*size,4096,3280)/4096)
 return Math.min(V,T(w*base/4096))
}
// 852dd0: ordinary phase 1 only, no special long-distance override or exemption.
export function dispersion(p,{V,theta,origin,sign,type2,pose=p.angle,size=1024,
  nearest,foot=0,flag=0,sequence=30,incoming=0}){
 const distance=D2(Math.max(0,Math.abs(origin[0])-4*Q),origin[1]-sign*57*Q)
 const selected=type2?I(distance,16*Q,40*Q,p.raw[7],p.raw[6]):p.raw[6]
 const terms={base:250,body:I(Math.abs(wrap(theta-pose)),1365,6827,0,500),
   height:I(origin[2],8*size,64*size,0,350),context:I(incoming,2670,11214,0,interp(sequence,30,0,0,350)),
   energy:interp(p.energy,37500,18374,0,100),pressure:interp(nearest,131072,49152,0,400),
   speed:I(V,13350,18690,0,550),foot:foot*250,flag:flag*250}
 const score=Object.values(terms).reduce((a,b)=>a+b,0)
 const scaled=(a,b)=>I(score,0,2750,0,attr(p,selected,a,b))
 const az=scaled(1045,450),loss=scaled(745,249),rise=scaled(774,387)
 return {selected,terms,score,az,rise,loss,V,reduced:T(V*(4096-loss)/4096)}
}
// 8515c0: use Vbefore here if clip raises low vertical velocity before dot.
export function limits(p,incoming,outgoing,size=1024,Vbefore=null){
 const r=db[p.anim]
 if(p.mode!==11||r?.[2]!=='KICK')return null
 const raw=+r[6],V=Vbefore??T(Math.hypot(...outgoing)),U=T(Math.hypot(...incoming))
 const cos=U&&V?T(64*T(64*incoming.reduce((s,x,i)=>s+x*outgoing[i],0)/V)/U):0
 const bonus=U&&V?I(cos,-4096,4096,T(U/2),U):0
 const mid=T(T((21360*raw+32)/64)*size/1024)
 const lo=bonus+T(mid*820/1024),hi=bonus+T(mid*1228/1024)
 return {raw,cos,U,bonus,lo,hi,limited:Math.min(hi,Math.max(lo,V)),verticalBranch:!!(+r[5]&1)}
}
export function explain(f,p,O,cmd,theta,request,special,shot,dt,vector){
 const b=forecast(f,dt),sign=-Math.sign(f.players[11*p.team].y)
 const nearest=Math.min(...f.players.filter(q=>q.active&&q.team!==p.team).map(q=>D2(p.x-q.x,p.y-q.y)))
 const initial=capped(p,cmd,request,O,special)
 const calc=(level,foot,flag)=>dispersion(p,{V:level,theta,origin:O,sign,type2:shot,nearest,foot,flag})
 const central=calc(initial,0,0)
 const low=calc(initial,1,1)
 const range=[low.reduced,initial]
 const factor=vector??[Math.sin(theta*Math.PI/8192),-Math.cos(theta*Math.PI/8192),215/2048]
 const v=factor.map(x=>T(x*central.reduced/Math.hypot(...factor)))
 const fence=limits(p,b.slice(3,6),v)
 return {initial,central,range,fence,estimate:fence?.limited??central.reduced}
}
