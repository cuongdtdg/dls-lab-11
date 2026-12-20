import {Q} from '../engine/index.mjs'
import {step} from '../engine/index.mjs'
import {dist,reach} from './space.mjs'
import {forecast} from './territory.mjs'

// Contact classification is deliberately descriptive.  It does not claim an
// exact animation ID when the engine has not exposed one in the frame.
export function incomingContext(s){
 const p=s.me.p
 let projected=s.f.ball.slice()
 for(let i=0;i<Math.max(0,Math.min(390,p.eta||0));i++)projected=step(projected,s.f.ground)
 const height=projected[2]/Q
 const vertical=projected[5]/Q
 const friends=s.friends.filter(a=>a!==s.me&&a.valid&&a.p.slot)
 const foes=s.foes.filter(a=>a.valid&&a.p.slot)
 const teammates=friends.map(a=>{
  const at=forecast(a,Math.max(1,p.eta||0))
  return {id:a.id,at,distance:dist(s.base,at),reach:reach(a,...s.base,true)}
 }).sort((a,b)=>a.distance-b.distance)
 const nearest=teammates[0]??null
 const opponent=foes.map(a=>({id:a.id,reach:reach(a,...s.base,true)}))
   .sort((a,b)=>a.reach-b.reach)[0]??null
 return {height,vertical,teammates,nearest,opponent,
   aerial:height>=.8||Math.abs(vertical)>1.5,
   high:height>=2,
   pressure:opponent&&opponent.reach<=Math.max(1,p.eta||0)+12}
}

function modeOf(z){
 if(z.kind?.startsWith('Khống chế'))return 'control'
 if(/Đánh đầu/.test(z.kind))return 'header'
 if(/Vô lê/.test(z.kind))return 'volley'
 if(/Một chạm/.test(z.kind))return 'one-touch'
 return z.key==='C'?'loft':'ground'
}

// Give the planner an explicit contact description and a future-continuity
// value.  This is a ranking feature, not a fabricated success probability.
export function annotateContact(s,rows,ctx=incomingContext(s)){
 for(const z of rows){
  const mode=modeOf(z),near=ctx.nearest
  const canContinue=!!near&&near.distance<16&&(!ctx.opponent||near.reach<ctx.opponent.reach)
  const direct=mode==='header'||mode==='volley'||mode==='one-touch'
  const heightFit=ctx.high?(direct?1:0):mode==='control'?1:0.5
  const continuity=canContinue&&direct?near.distance<12?2:1:0
  z.contact={mode,height:ctx.height,vertical:ctx.vertical,nearest:near?.id??null,
    nearestDistance:near?.distance??null,canContinue,heightFit,continuity,
    aerial:ctx.aerial,pressure:ctx.pressure}
  z.contactPriority=continuity+heightFit-(ctx.pressure&&mode==='control'?0.25:0)
  if(ctx.aerial&&direct&&canContinue)z.objective='Tiếp bóng một chạm để duy trì triển khai'
 }
 return rows
}

export function rankContact(rows){
 return rows.toSorted((a,b)=>(b.contactPriority??0)-(a.contactPriority??0))
}
