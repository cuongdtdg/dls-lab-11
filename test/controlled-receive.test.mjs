import test from 'node:test'
import assert from 'node:assert/strict'
import {step,Q} from '../engine/index.mjs'
import {preserveIncomingBall,integrateOwnedBall} from '../src/forward-events-14.mjs'
import {Tape,tapes} from '../src/replay.mjs'
import {Runner} from '../src/runner.mjs'
import {controlIdentity} from '../src/control-core.mjs'

test('CONTROL preserves incoming velocity until a later contact',()=>{
 const ball=[1000,2000,5000,700,-400,30,12,-8,0,806]
 const at=preserveIncomingBall(ball)
 assert.deepEqual(at.slice(0,3),ball.slice(0,3))
 assert.deepEqual(at.slice(3,6),ball.slice(3,6))
 assert.notDeepEqual(at.slice(3,6),[0,0,0])
})

test('owned-ball integration uses the engine step between touches',()=>{
 const ball=[1000,2000,4119,700,-400,0,12,-8,0,806]
 const ground=[8192,8192]
 assert.deepEqual(integrateOwnedBall(ball,ground),step(ball,ground))
})

test('incoming planner exposes directional first-touch intents', {skip:!tapes.includes('live-1797736846879')},()=>{
 const tape=new Tape('live-1797736846879')
 try{
  let input
  for(let i=0;i<tape.n;i++){
   const f=tape.at(i),p=f.players[f.selected]
   if(f.ok&&f.att&&!f.owners.length&&p.task===4&&p.eta>15&&p.eta<105){
    input={b:tape.bytes(i),index:i,at:0,epoch:0,identity:controlIdentity(f),generation:1,guidedMode:true};break
   }
  }
  assert(input)
  const plan=new Runner().consume(input).plan
  const row=plan.choices.find(x=>x.controlIntent==='first-touch')
  assert(row)
  assert.equal(row.receiver,plan.id)
  assert(Array.isArray(row.to)&&row.to.length===2&&row.to.every(Number.isFinite))
 }finally{tape.close()}
})
