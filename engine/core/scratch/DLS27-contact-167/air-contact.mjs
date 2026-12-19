import control from './air-controls.json' with {type:'json'}
import {clips,height} from './air-model.mjs'
const T=Math.trunc
export function contact(p,z,F=3){
 const c=clips.get(p.anim),row=control[p.anim]
 if(!c&&!row)return {}
 const h=p.u.readUInt16LE(120)
 const zRef=c?height(p,c):Math.max(4119,T(T(row[0]*381/128)*h/128))
 const dz=z-zRef,upper=row?6144:4096|(F&8192)
 const gate=row?((dz-6145)>>>0)>=((-10241)>>>0):!!(F&0x20000)||dz>=-4096&&dz<=upper
 const term=row?T(Math.abs(dz)*469/4096):Math.abs(dz)>>>3
 return {zRef,dz,gate,penaltyZ:term**2}
}
export function proximity(a,b){return Math.hypot(a.x-b.x,a.y-b.y)/32768}
