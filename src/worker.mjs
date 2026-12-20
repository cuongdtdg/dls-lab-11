import {parentPort,workerData} from 'node:worker_threads'
import {Runner} from './runner.mjs'
import {snapshot} from '../engine/index.mjs'
import {view} from './view.mjs'

// Worker roles are immutable. Feedback never completes a snapshot job.
const strategy=workerData?.role==='strategy'
const runner=new Runner()
parentPort.on('message',msg=>{
 const {job,generation,show}=msg
 try{
  if(!msg.b){runner.consume(msg);return}
  const result=runner.consume({...msg,show:false,planner:strategy?'incremental':'legacy'})
  const {plan}=result
  plan.generation=generation
  parentPort.postMessage({...result,job,generation})
  // Send control first. Pitch rendering cannot age a completed command.
  if(show&&!strategy){
   try{parentPort.postMessage({job,generation,view:view(snapshot(Buffer.from(msg.b)),plan)})}
   catch(e){parentPort.postMessage({job,generation,viewError:e.message})}
  }
 }catch(e){parentPort.postMessage(msg.b?{job,generation,error:e.message}:{feedbackError:e.message})}
})
