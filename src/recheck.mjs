import {build,dist} from './space.mjs'
import {shotIssue} from './finishing.mjs'
import {prepare} from './territory.mjs'
import {probe,delivery,carry} from './attack.mjs'

// At the DOWN boundary the planner's frame and the measured stick can
// both differ from the proposal. Re-evaluate one command, never a search.
export function recheck(f,z,deg){
 return check(f,z,deg,prepare(build(f)),false)
}
function check(f,z,deg,s,screen){
 const x={key:z.key,n:z.n,deg,aimPoint:z.aimPoint,intended:z.intended,target:z.target}
 const p=s.me.p
 if(!p.has&&(p.task!==4||p.eta<=x.n+17||p.eta>105))return {why:'deadline'}
 if(z.shot&&(x.key!=='A'||x.intended!=='shot'||!x.aimPoint))return {why:'shot-contract'}
 if(!z.shot&&z.receiver==null)return {why:'missing-recipient'}
 // A directional CONTROL names the receiving actor for intent tracking. It
 // is not a pass recipient and must not be sent through delivery().
 if(z.controlIntent){
  return {why:z.receiver===f.selected?null:'recipient',deg,when:z.time??p.eta,
   to:z.to,first:z.receiver}
 }
 const o=probe(s,x)
 const u=delivery(s,x,p.has?null:s.shared.path[o.when],o)
 let why=u.reject??(!!u.shot!==!!z.shot?'family':u.receiver!==z.receiver?'recipient':
   Math.min(u.opening,u.margin,u.fast)<=0?'pressure':u.narrow?'core':null)
 if(!why&&screen&&u.shot)why=shotIssue(s,u,x=>probe(s,x),!p.has)
 return {why,deg,when:o.when,to:u.to,first:u.receiver??u.first,trajectory:u.trajectory}
}

// This ordering is scoped to the measured root. A rejected nominal
// launch can still be useful as a tactical target at another power.
// It must not displace every executable option in a short search slice.
export function rootReadiness(f,actions){
 const priority=new Map()
 if(!f?.att||f.owners.length!==1||f.owners[0]!==f.selected)return priority
 const s=prepare(build(f))
 const drives=actions.filter(a=>a.family==='carry')
 const lanes=new Map(carry(s,drives.map(a=>a.deg)).map(z=>[z.deg,z]))
 const before=dist(s.me.xy,s.end)
 for(const a of actions){
  if(a.family==='carry'){
   const lane=lanes.get(a.deg)
   const clear=lane&&Math.min(lane.margin,lane.opening)>0
   priority.set(a,!clear?4:dist(lane.to,s.end)<before?1:3)
  }else if(['shot','groundPass','loftPass'].includes(a.family)){
   const shot=a.family==='shot'
   const z={...a,shot,intended:shot?'shot':a.key==='C'?'loft':'feet',aimPoint:a.target,target:a.receiver}
   const checked=check(f,z,a.deg,s,true)
   priority.set(a,checked.why?4:shot?0:2)
  }
 }
 return priority
}
