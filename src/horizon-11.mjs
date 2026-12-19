import {gain} from './search.mjs'
import {valueAt} from './opportunity.mjs'

// The planner already verifies one continuation.  This module turns that
// continuation into an explicit third payoff dimension so future state value
// participates in the same minimax comparison as safety and space.
export function horizonValue(s,z,base){
 const next=z.follow
 const at=next?.to??z.to
 const time=next?.t??z.time??0
 if(!at||!Number.isFinite(time))return {value:-1,depth:1,at:null,time}
 const value=valueAt(s,at,time)
 const utility=gain(value,base,Math.max(0,time))
 return {value:utility,depth:next?2:1,at,time}
}

export function attachHorizon(s,rows,base){
 for(const z of rows){
  const h=horizonValue(s,z,base)
  z.horizon=h
  if(Array.isArray(z.payoff))z.payoff.push(h.value)
 }
 return rows
}
