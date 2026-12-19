import fs from 'node:fs'
import {createInterface} from 'node:readline'
import {Runner,signature} from '../src/runner.mjs'
import {frameAt} from '../src/capture.mjs'

export async function replay(base){
 const fd=fs.openSync(base+'.raw','r'),runner=new Runner(),pending=new Map()
 const result={checked:0,missing:0,unverified:0,differences:[]}
 let complete=true
 try{
  const lines=createInterface({input:fs.createReadStream(base+'.ndjson')})
  for await(const line of lines){
   const x=JSON.parse(line)
   if(x.type==='dispatch'){
    const {input}=x
    if(input.index==null){complete=false;result.missing++;continue}
    if(complete)pending.set(input.index,signature(runner.consume({...input,b:frameAt(fd,input.index)}).plan))
   }else if(x.type==='feedback'&&complete)runner.consume(x.input)
   else if(x.type==='decision'){
    if(!complete){result.unverified++;continue}
    const predicted=pending.get(x.index)
    if(!predicted||JSON.stringify(predicted)!==JSON.stringify(x.signature))result.differences.push(x.tick)
    result.checked++;pending.delete(x.index)
   }
  }
 }finally{fs.closeSync(fd)}
 result.unverified+=pending.size
 return result
}
if(process.argv[1]?.endsWith('reproduce.mjs')){
 const id=process.argv[2]
 if(!/^\d+$/.test(id))throw Error('npm run reproduce -- <session>')
 const r=await replay('evidence/live-'+id)
 console.log(r)
 if(!r.checked||r.differences.length||r.unverified||r.missing)process.exitCode=1
}
