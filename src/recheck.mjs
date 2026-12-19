import {build} from './space.mjs'
import {prepare} from './territory.mjs'
import {probe,delivery} from './attack.mjs'

// At the DOWN boundary the planner's frame and the measured stick can
// both differ from the proposal. Re-evaluate one command, never a search.
export function recheck(f,z,deg){
 const x={key:z.key,n:z.n,deg,aimPoint:z.aimPoint,intended:z.intended,target:z.target}
 const s=prepare(build(f)),p=s.me.p
 if(!p.has&&(p.task!==4||p.eta<x.n+17||p.eta>105))return {why:'deadline'}
 const o=probe(s,x)
 const u=delivery(s,x,p.has?null:s.shared.path[o.when],o)
 const why=u.reject??(u.receiver!==z.receiver?'recipient':
   Math.min(u.opening,u.margin,u.fast)<=0?'pressure':u.narrow?'core':null)
 return {why,deg,when:o.when,to:u.to,first:u.receiver??u.first,trajectory:u.trajectory}
}
