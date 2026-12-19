import {decode} from './core/dls-lab/src/state.mjs'
import {extended} from './core/scratch/DLS27-contact-167/snapshot.mjs'
export const sizes=[2064,16712,21416,27672,39192]
export function snapshot(payload,{legacy=false}={}){
 if(!Buffer.isBuffer(payload)||!sizes.includes(payload.length))throw RangeError('payload size')
 const x=Buffer.from(payload),f=decode(x.subarray(0,2064),!legacy)
 f.tier=['basic','field','cache','path','contact'][sizes.indexOf(x.length)]
 if(f.tier==='basic')return f
 extended(f,x)
 if(f.tier!=='contact')return f
 const ex=f.head.subarray(25608)
 f.ev=ex.subarray(0,104)
 f.flag=f.ev[12];f.code=f.ev.readInt8(13);f.who=f.ev.readInt32LE(4)*11+f.ev.readInt32LE(8)
 f.xyz=Array.from({length:6},(_,i)=>f.ev.readInt32LE(16+4*i))
 for(const p of f.players){
  const h=ex.subarray(256+512*p.id,768+512*p.id)
  p.w=k=>h.readInt32LE(k-0x808)
  p.s=k=>h.readInt16LE(k-0x808)
  p.c=k=>h[k-0x808]
 }
 return f
}
export const playable=f=>!!(f?.ok&&f.phase===1)
export const adjacent=(a,b)=>playable(a)&&playable(b)&&a.tier===b.tier&&a.tick+1===b.tick&&a.devUs<=b.devUs&&a.players.every((p,i)=>{
 const q=b.players[i]
 return p.active===q.active&&(!p.active||p.count+1===q.count&&p.attrs===q.attrs)
})
export const event=(a,b)=>!a.ev.subarray(4,40).equals(b.ev.subarray(4,40))
