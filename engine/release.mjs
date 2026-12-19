import {lockedKick,rotate} from './core/scratch/DLS27-contact-167/model.mjs'
import {classify} from './core/scratch/DLS27-contact-167/prior-kind.mjs'
import {travel} from './core/scratch/DLS27-contact-167/flight.mjs'
import {D2} from './core/scratch/DLS27-static-167/model.mjs'
import {clips} from './core/scratch/DLS27-contact-167/air-model.mjs'
// Caller 851948..8519a8. The two outputs of 851ae0 have distinct consumers.
export function resolve(f,id){
 const p=f.players[id],clip=clips.get(p.anim)
 if(!clip||p.c(0x961)<1||!f.ground)return null
 const k=lockedKick(p,f.ground),spin=[p.w(0x9a0),p.w(0x9a4),p.w(0x9a8)]
 if(!Number.isFinite(k.mid))return null
 const c=classify(f,id,[...k.O,...k.v,...spin,Math.trunc(Math.hypot(...k.v))])
 const mode=p.c(0x80d),slot=p.c(0x963),o=28+36*p.team
 const d=D2(f.head.readInt32LE(o)-k.O[0],f.head.readInt32LE(o+4)-k.O[1])
 const code=c.code===1&&[6,15].includes(mode)?7:c.code
 const horizon=c.code===2?c.k:c.code===5?0:c.code===1?
  (slot<=10?travel(c.s,d,f.ground):30+Math.trunc(c.s/267)):c.h-5
 const bypass=mode===12||!!(clip.flags&1)
 if(horizon==null&&!bypass)return null
 const mid=bypass?spin[2]:k.mid
 const velocity=bypass?k.v:rotate(k.v,mid,horizon)
 return {id,code,mode,slot,bypass,horizon,mid,raw:k.v,base:k.variants[1],velocity,
  spinRange:bypass?[mid,mid]:[mid-128,mid+127],
  ball:[...k.O,...velocity,...spin.slice(0,2),mid,Math.trunc(Math.hypot(...velocity))]}
}
// Retrospective diagnostic only. Never use the observed post-contact spin to plan.
export function withObservedSpin(r,z){return r.bypass?r.raw:rotate(r.raw,z,r.horizon)}
