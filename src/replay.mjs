import fs from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {snapshot} from '../engine/index.mjs'
const root=new URL('../../scratch/DLS27-contact-167/',import.meta.url)
export const N=39192,S=N+8
const demo=new URL('../demo/',import.meta.url)
const names=(dir,re)=>fs.existsSync(dir)?fs.readdirSync(dir).filter(x=>re.test(x)).map(x=>x.split('.')[0]):[]
const local=new URL('../evidence/',import.meta.url)
const captures=names(local,/^live-\d+\.raw$/).filter(n=>fs.existsSync(new URL(n+'.json',local))&&fs.statSync(new URL(n+'.raw',local)).size>=S)
const raw=names(root,/^[a-z]\d+\.raw$/)
export const tapes=[...new Set([...raw,...captures,...names(demo,/^[a-z]\d+\.gz$/)])]
export class Tape{
 constructor(name){
  this.name=name
  if(!tapes.includes(name))throw Error('Tên replay không hợp lệ')
  this.name=name
  if(!raw.includes(name)&&!captures.includes(name)){
   this.demo=gunzipSync(fs.readFileSync(new URL(name+'.gz',demo)),{maxOutputLength:32*1024*1024})
   this.n=this.demo.length/N
   if(!Number.isInteger(this.n))throw Error('Đoạn mẫu thiếu khung')
   return
  }
  const url=new URL(name+'.raw',captures.includes(name)?local:root)
  this.n=Math.floor(fs.statSync(url).size/S)
  this.fd=fs.openSync(url,'r')
 }
 bytes(i){
  if(!Number.isInteger(i)||i<0||i>=this.n)throw RangeError('Khung ngoài bản ghi')
  if(this.demo)return Buffer.from(this.demo.subarray(i*N,(i+1)*N))
  const b=Buffer.allocUnsafe(N)
  if(fs.readSync(this.fd,b,0,N,i*S+8)!==N)throw Error('Replay ngắn')
  return b
 }
 at(i){return snapshot(this.bytes(i))}
 find(t){for(let i=0;i<this.n;i++)if(this.bytes(i).readInt32LE()===t)return i;return -1}
 close(){if(this.fd!=null)fs.closeSync(this.fd)}
}
