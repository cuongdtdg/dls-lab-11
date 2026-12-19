import fs from 'node:fs'
import {finished} from 'node:stream/promises'
import {N,S} from './replay.mjs'

// Recording is local, append-only and bounded. A disk stall must not
// accumulate unlimited buffers or turn a hole into apparently exact replay.
export class Capture{
 constructor(file){
  this.n=0;this.missing=0
  this.out=fs.createWriteStream(file,{flags:'wx',highWaterMark:4*1024*1024})
  this.out.on('error',e=>{this.error=e.message})
 }
 add(bytes,ms){
  if(this.error||this.out.writableNeedDrain||bytes.length!==N){
   this.missing++
   return null
  }
  const b=Buffer.allocUnsafe(S)
  b.writeDoubleLE(ms);b.set(bytes,8)
  this.out.write(b)
  return this.n++
 }
 async close(){
  this.out.end()
  try{await finished(this.out)}catch(e){this.error=e.message}
  return {frames:this.n,missing:this.missing,error:this.error}
 }
}
export function frameAt(fd,index){
 if(!Number.isSafeInteger(index)||index<0)throw Error('Khung không được ghi')
 const b=Buffer.allocUnsafe(N)
 if(fs.readSync(fd,b,0,N,index*S+8)!==N)throw Error('Bản ghi thiếu khung')
 return b
}
