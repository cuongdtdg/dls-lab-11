import test from 'node:test'
import assert from 'node:assert/strict'
import {Worker} from 'node:worker_threads'
import {Tape} from '../src/replay.mjs'
import {snapshot} from '../engine/index.mjs'
import {Runner} from '../src/runner.mjs'
import {ControlCore, controlIdentity} from '../src/control-core.mjs'
import {acceptStrategyPlan,workerBusyForResult} from '../src/strategy-gate.mjs'

function sample(){
 const tape=new Tape('g6'),b=tape.bytes(2383),frame=snapshot(b)
 return {tape,b,frame}
}

test('Runner exposes legacy and incremental plans through the same contract',()=>{
 const {tape,b,frame}=sample()
 try{
  const runner=new Runner(),at=performance.now()
  const old=runner.consume({b,at,identity:controlIdentity(frame),epoch:0,show:true,index:0})
  const next=runner.consume({b,at,identity:controlIdentity(frame),epoch:0,show:true,index:0,planner:'incremental'})
  assert(old.plan.best)
  assert(next.plan.best)
  assert.equal(next.plan.planner,'incremental')
  assert(next.plan.advisor)
  assert(next.view?.plan?.planner==='incremental')
  const core=new ControlCore()
  const estimate=core.update({frame,ms:at,dt:1,ready:true,usable:true,
    diag:{epoch:0,interval:16,backlog:0}},next.plan,at)
  assert.equal(estimate.fresh,true)
  assert.equal(estimate.action.key,next.plan.best.key)
 }finally{tape.close()}
})

test('strategy mode publishes a fast fallback before the incremental result',async()=>{
 const {tape,b,frame}=sample()
 const worker=new Worker(new URL('../src/worker.mjs',import.meta.url),{execArgv:[]})
 const messages=[]
 try{
  const done=new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('strategy worker timeout')),5000)
   worker.on('error',reject)
   worker.on('message',message=>{
    if(message.error)return reject(Error(message.error))
    messages.push(message)
    if(messages.length===2){clearTimeout(timer);resolve()}
   })
  })
  const at=performance.now()
  worker.postMessage({b,at,identity:controlIdentity(frame),epoch:0,show:false,index:0,planner:'incremental'})
  await done
  assert.equal(messages[0].intermediate,true)
  assert(messages[0].plan.best)
  assert.equal(messages[1].intermediate,false)
  assert.equal(messages[1].plan.planner,'incremental')
  assert(messages[1].plan.advisor)
 }finally{
  await worker.terminate()
  tape.close()
 }
})

test('stale strategy results never replace the active fallback',()=>{
 const fallback={tick:10,at:100,best:{kind:'fallback'}}
 const fresh={tick:11,at:140,best:{kind:'strategy'}}
 const old={tick:9,at:20,best:{kind:'stale'}}
 assert.equal(acceptStrategyPlan(fallback,fresh,180,55).accepted,true)
 assert.equal(acceptStrategyPlan(fallback,fresh,210,55).plan,fallback)
 assert.equal(acceptStrategyPlan(fallback,old,180,55).reason,'stale')
})

test('the worker remains busy until the strategic result is final',()=>{
 assert.equal(workerBusyForResult(true),true)
 assert.equal(workerBusyForResult(false),false)
 assert.equal(workerBusyForResult(undefined),false)
})

