import {angle,dist,clamp,inside,point,control} from './space.mjs'
import {forecast,threat,offside,lines} from './territory.mjs'
import {Q} from '../engine/index.mjs'
import {liftB,passRow} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import {delta} from './finishing.mjs'
const powers=new Map()
export function strength(d,ground){
 const id=ground.join()
 if(!powers.has(id)){
  const rows=[]
  for(let n=3;n<=29;n++)rows.push([n,passRow(liftB(n),ground).y[105]/Q])
  powers.set(id,rows)
 }
 return powers.get(id).find(x=>x[1]>=d)?.[0]??29
}

export const receptionSlack=(us,them,ballEta)=>them-Math.max(us,ballEta)

// C is the lofted control.  Keep it for a line-breaking or genuinely long
// delivery, and for the deep-wing cross context.  A nearby receiver should
// stay on the ground-pass path so that the next touch is not delayed by an
// avoidable aerial control.
export function loftContext(s,from,m,eta){
 const forward=(m.at[1]-from[1])*s.sign
 const crossed=lines(s,from,m.at,Math.max(30,eta))>0
 const deepWing=Math.abs(from[0])>6&&s.sign*from[1]>29&&
   (forward>3||s.sign*from[1]>42)
 const long=m.len>=16
 const reason=crossed?'line-break':deepWing?'deep-cross':long?'long-flight':null
 return {allowed:!!reason,reason,crossed,deepWing,long}
}

export function validatePass(s,req,o,ally,origin,tie){
 if(!ally)return 'no-receiver'
 if(tie)return 'ambiguous-contact'
 if(req.target!=null&&req.target!==ally.id)return 'wrong-receiver'
 if(o.top!=null&&o.top!==ally.id)return 'assist-mismatch'
 const receiver=s.friends.find(a=>a.id===ally.id)
 if(!receiver?.p.slot)return 'keeper-backpass'
 if(offside(s,forecast(receiver,o.when),o.when,origin))return 'offside'
}
export function correctPass(req,origin,vel){
 if(!req.aimPoint||req.refined)return
 const e=delta(angle(origin,req.aimPoint),angle([0,0],vel))
 if(Math.abs(e)<360/16384)return
 return {...req,deg:delta(req.deg+e,0),refined:true}
}
