import {parentPort} from 'node:worker_threads'
import {Runner} from './runner.mjs'
const fastRunner=new Runner(),strategyRunner=new Runner()
parentPort.on('message',msg=>{
 try{
  if(msg.planner==='incremental'&&msg.b){
   // Publish a fresh legacy plan before doing the slower strategic pass.
   // The parent keeps this plan active while the second pass is computed.
   const fast=fastRunner.consume({...msg,planner:'legacy'})
   if(fast)parentPort.postMessage({...fast,intermediate:true,planner:'legacy'})
   setImmediate(()=>{
    try{
     const result=strategyRunner.consume({...msg,planner:'incremental'})
     if(result)parentPort.postMessage({...result,intermediate:false,planner:'incremental'})
    }catch(e){parentPort.postMessage({error:e.message,planner:'incremental'})}
   })
  }else{
   const result=fastRunner.consume(msg)
   if(!msg.b&&(msg.commit||msg.invalid))strategyRunner.consume(msg)
   if(result)parentPort.postMessage(result)
  }
 }catch(e){parentPort.postMessage({error:e.message})}
})

