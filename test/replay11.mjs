import fs from 'node:fs'
import {createInterface} from 'node:readline'
import {Runner} from '../src/runner.mjs'
import {decide} from '../../dls-lab-1/src/planner.mjs'
import {Pilot} from '../../dls-lab-1/src/pilot.mjs'
import {snapshot} from '../engine/index.mjs'
import {frameAt} from '../src/capture.mjs'

export async function compareReplay(base){
 const fd=fs.openSync(base+'.raw','r'),lines=createInterface({input:fs.createReadStream(base+'.ndjson')})
 const modern=new Runner(),oldPilot=new Pilot(),rows=[]
 const stats={frames:0,modern:{},baseline:{},boundaryBrake:0,contactDirect:0,depth2:0,finiteErrors:0}
 const add=(m,k)=>m[k]=(m[k]??0)+1
 try{
  for await(const line of lines){
   const x=JSON.parse(line)
   if(x.type==='feedback'){
    const i=x.input
    if(i?.invalid)oldPilot.invalidate(i.invalid)
    else if(i?.commit)oldPilot.commit(i.commit)
    modern.consume(i)
    continue
   }
   if(x.type!=='dispatch'||x.input?.index==null)continue
   const input=x.input,b=frameAt(fd,input.index),f=snapshot(Buffer.from(b))
   const modernResult=modern.consume({...input,b})?.plan
   const old=decide(f,{pilot:oldPilot,epoch:input.epoch,all:true})
   const mz=modernResult?.best,oz=old.best
   stats.frames++
   add(stats.modern,modernResult?.stage??'wait'); add(stats.baseline,old.stage??'wait')
   if(mz?.motion?.boundary?.braking)stats.boundaryBrake++
   if(mz?.contactUtility===1)stats.contactDirect++
   if(mz?.horizon?.depth>=2)stats.depth2++
   for(const z of modernResult?.choices??[]){
    if(!Number.isFinite(z.deg)||z.payoff?.some(v=>!Number.isFinite(v)))stats.finiteErrors++
   }
   rows.push({index:input.index,tick:f.tick,stage:modernResult?.stage,modern:mz&&{kind:mz.kind,key:mz.key,receiver:mz.receiver,deg:mz.deg,contact:mz.contact?.mode,depth:mz.horizon?.depth,brake:mz.motion?.boundary?.braking},baseline:oz&&{kind:oz.kind,key:oz.key,receiver:oz.receiver,deg:oz.deg}})
  }
 }finally{fs.closeSync(fd)}
 return {stats,rows}
}

if(process.argv[1]?.endsWith('replay11.mjs')){
 const id=process.argv[2]??'1797656627860'
 const base='evidence/live-'+id
 const result=await compareReplay(base)
 fs.writeFileSync('evidence/replay11.json',JSON.stringify(result,null,1))
 console.log(JSON.stringify({stats:result.stats,rows:result.rows.length},null,1))
}
