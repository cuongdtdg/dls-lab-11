import {parentPort} from 'node:worker_threads'
import {Runner} from './runner.mjs'
const runner=new Runner()
parentPort.on('message',msg=>{
 try{
  const result=runner.consume(msg)
  if(result)parentPort.postMessage(result)
 }catch(e){parentPort.postMessage({error:e.message})}
})
