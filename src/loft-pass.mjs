import {step,Q} from '../engine/index.mjs'
import {inside,canAt,reach} from './space.mjs'
const xy=b=>[b[0]/Q,b[1]/Q]

// keep starts at release. base starts at observation. An opponent may
// redirect immediately or continue the current order until release.
export function loftRace(first,ground,order,when){
 const preview=[],over=new Set()
 const trajectory={when,tick:0,over:[],marker:null}
 let b=first
 for(let j=1;j<=180;j++){
  b=step(b,ground)
  const at=xy(b),h=b[2]/Q
  trajectory.tick=j
  if(!inside(at))return {reject:'loft-out',trajectory}
  if(j%4===1)preview.push([...at,h])
  let ally,tie=false
  for(const a of order){
   const high=h>Math.max(a.h,4119/Q)
   if(a.own){
    // The speed limit belongs to the ordinary control search only.
    if(high||b[9]>12549||!canAt(a,...at,j,true))continue
    if(ally)tie=true
    else ally={id:a.id,j,at,h}
   }else{
    const nominal=canAt(a,...at,j,true),redirect=canAt(a,...at,when+j,false)
    if(!nominal&&!redirect)continue
    if(high){if(a.p.slot)over.add(a.id);continue}
    return {reject:'loft-intercept',trajectory:{...trajectory,marker:a.id,at,h,nominal,redirect}}
   }
  }
  if(!ally)continue
  // Once an ally can touch, continued free flight is counterfactual.
  // Measure pressure at that point separately from interceptions en route.
  let margin=391,fast=391
  for(const a of order)if(!a.own){
   const n=reach(a,...at,true)-j,r=reach(a,...at,false)-when-j
   if(Math.min(n,r)<Math.min(margin,fast))trajectory.marker=a.id
   margin=Math.min(margin,n);fast=Math.min(fast,r)
  }
  trajectory.over=[...over]
  trajectory.slack=Math.min(margin,fast)
  // The opponent can already occupy the ground but could not reach
  // this height. Keep the first aerial candidate for separate analysis.
  trajectory.pressured=trajectory.slack<=0
  return {ally,tie,trajectory,preview,margin,fast}
 }
 return {reject:'loft-horizon',trajectory}
}
