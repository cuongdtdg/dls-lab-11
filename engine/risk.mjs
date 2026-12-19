import {groups} from './core/scratch/DLS27-contact-167/load.mjs'
import {openingRisk} from './core/scratch/DLS27-contact-167/pad-risk.mjs'
import {contact} from './core/scratch/DLS27-contact-167/air-contact.mjs'
import {free} from './core/scratch/DLS27-field-167/predict.mjs'
import {resolve} from './release.mjs'
export function risk(f,p,k){
 const closest=openingRisk(f,p.id,k),scheduled=[]
 for(const q of f.players){
  const j=q.c(0x961)
  if(q.team===p.team||!q.active||!j||j>k)continue
  const d=t=>Math.hypot(q.x-p.x+(q.vx-p.vx)*t,q.y-p.y+(q.vy-p.vy)*t)/32768
  const dx=q.vx-p.vx,dy=q.vy-p.vy
  const t=Math.min(k,Math.max(0,-((q.x-p.x)*dx+(q.y-p.y)*dy)/(dx*dx+dy*dy||1)))
  scheduled.push({id:q.id,task:q.task,group:groups[q.anim],due:j,depth:d(t),atDue:d(j)})
 }
 return {closest,scheduled,any:scheduled.some(s=>s.depth<=2.5),atDue:scheduled.some(s=>s.atDue<=2.5)}
}
export function schedule(f,p){
 const k=p.c(0x961),group=groups[p.anim]
 if(!p.active||!k||k>55||!['CONTROL','KICK','GKSAVE'].includes(group))return null
 const incoming=free(f,k).ball[k]
 return {id:p.id,clip:p.anim,group,k,due:f.tick+k,task:p.task,incoming:incoming.slice(0,3),
  vertical:contact(p,incoming[2]),risk:risk(f,p,k),release:group==='KICK'?resolve(f,p.id):null}
}
