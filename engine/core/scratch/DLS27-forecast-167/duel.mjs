import {wrap} from './engine.mjs'
// Candidate score for 0x859e1c after pose sampling and the caller's gates.
export function jitter(seed,id){
 let s=(seed^id)>>>0
 if(s<=1)s=1
 s^=s<<13;s^=s>>>17;s^=s<<5
 return ((Math.imul(s,1664525)+1013904223)>>>24)
}
export function tackleScore({slide,seed,id,bodyDelta,oppositeDelta=null,miss,velocityError,base}){
 const n=slide?21:11
 const r=Math.trunc(miss/n),s=velocityError
 if(r>3*base||(!slide&&(r>base||s>Math.trunc(3*base/2))))return null
 const d=slide&&oppositeDelta!=null?Math.abs(wrap(oppositeDelta)):0
 if((d>>1)>2730)return null
 const components=[jitter(seed,id),Math.trunc(Math.abs(wrap(bodyDelta))*512/1365),d>>2,
   Math.trunc(r*2048/1638),Math.trunc(s*1024/1638)]
 return {components,score:components.reduce((a,b)=>a+b*b,0)}
}
export function tackleRange(raw){return {horizontal:[267*raw,267*raw+1334],vertical:[256,767]}}
