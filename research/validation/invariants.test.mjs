import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {sample,model} from './revisions.mjs'
import {read,load} from './data.mjs'
import * as m from '../../src/decision-core-14.mjs'
import {forecastPose,meet,projectedXY,fork} from '../../src/forward-state-14.mjs'
import {armTick,inputTick,flatProposal} from '../../src/forward-kick-14.mjs'
import {passRow,liftB} from '../../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import {Q} from '../../engine/index.mjs'
const rows=sample(load('corpus').selected)
const frames=rows.map(read)
const digest=x=>createHash('sha256').update(JSON.stringify(x,(_,v)=>v instanceof Map?[...v]:v)).digest('hex')
const cfg={maxDepth:1,maxCandidates:6}
const old=await model('8392cde')
const optimized=await model('4e0578b')
const original=await import('../../src/forward-state-14.mjs?rev=8392cde')
function interval(v){
 assert.ok(Number.isFinite(v.lower)&&v.lower>=-1&&v.lower<=v.upper&&v.upper<=1)
}
test('bad input, conflicting owners and input lag cannot authorize an action',()=>{
 const f=frames[0]
 for(const bad of [null,{...f,tier:'path'},{...f,sign:[1,1]},{...f,players:[]}])assert.equal(m.planFrame(bad).stage,'unavailable')
 assert.equal(m.planFrame({...f,mask:f.touch^1}).stage,'observe')
 const id=(f.selected+1)%22
 const duel={...f,owners:[f.selected,id],players:f.players.map(p=>p.id===id?{...p,has:true}:p)}
 assert.equal(m.planFrame(duel).reason,'multiple-owners')
 for(const config of [{halfLife:0},{maxWorldTicks:-1},{riskBudget:NaN},{lookahead:390}])
  assert.throws(()=>m.planFrame(f,config),RangeError)
})
test('contact clock, saturation, direction, lifetime and flat trajectory units',()=>{
 const root=m.initialState(frames[0])
 for(const key of 'ABC')for(let n=1;n<=30;n++){
  const a={key,n,deg:0},s=fork(root),arm=armTick(s,a)
  for(let i=1;i<=arm+105;i++){
   const q=inputTick(s,a,i)
   if(i<arm||i>=arm+105)assert.equal(q,null)
   else assert.deepEqual([q.power,q.left,q.aim],[n,105-i+arm,8192])
  }
  const row=passRow(liftB(n),root.ground),p=flatProposal(n,row.y[60]/Q,root.ground)
  for(let j=0;j<p.ticks;j++)assert.equal(p.samples[j][0]*Q,row.y[j])
 }
})
test('exact private motion equivalence on both signs and delayed poses',()=>{
 for(const f of frames){
  const s=m.initialState(f)
  for(const p of s.players.filter(x=>x.active)){
   const at=projectedXY(p)
   for(const k of [1,5,15,30,60]){
    const a=original.forecastPose(p,k)
    assert.deepEqual(at(k),[a.x/Q,a.y/Q])
    assert.deepEqual(forecastPose(p,k),a)
    for(const direct of [true,false])assert.equal(meet(p,s.ball,k,direct),original.meet(p,s.ball,k,direct))
   }
  }
 }
})
test('response sets, parent and sibling isolation, elapsed time, finite values, consistency of handoff',()=>{
 for(const f of frames.slice(0,12)){
  const s=m.initialState(f),before=digest(s),actions=m.generateActions(s)
  assert.ok(actions.length)
  const selected=[...new Set([...new Map(actions.map(a=>[a.family,a])).values(),...actions.filter(a=>a.support).slice(0,1)])]
  let conditions
  function simulate(a){
   const branches=m.transitionAction(s,a)
   assert.ok(branches.length)
   const cells=[...new Set(branches.flatMap(b=>b.conditions))].sort()
   conditions??=cells
   assert.deepEqual(cells,conditions)
   for(const {state:q,response:r} of branches){
    assert.ok(r.duration>0)
    assert.equal(q.tick-s.tick,r.duration)
    assert.equal(q.time-s.time,r.duration)
    assert.equal(q.corridor.length,r.duration)
    assert.equal(q.corridor.at(-1).tick,q.tick)
    assert.equal(q.ball.length,10)
    assert.deepEqual(q.ball,r.ball)
    assert.equal(q.owner,r.owner)
    assert.equal(q.selected,r.selected)
    assert.deepEqual(q.players.filter(p=>p.has).map(p=>p.id),q.owner==null?[]:[q.owner])
    assert.ok(q.ball.every(Number.isFinite))
    assert.ok(q.players.every(p=>!p.active||p.orders.length===p.latency&&[p.x,p.y,p.vx,p.vy].every(Number.isFinite)))
    assert.ok(!q.terminal||!q.controlReady)
    assert.ok(!('meter' in q))
    interval(m.stateValue(q))
   }
   return digest(branches.map(b=>[b.response,b.state.players,b.state.queues,b.state.history]))
  }
  const results=selected.map(simulate)
  assert.deepEqual(selected.reverse().map(simulate),results.reverse())
  assert.equal(digest(s),before)
  const g=m.fieldFor(s)
  assert.equal(g.ownCount+g.opponentCount+g.contestedCount+g.unknownCount,486)
  assert.ok(g.values.every(c=>c.lower<=c.upper))
 }
})
test('one-ply independent interval backup, local regret and complete comparisons',()=>{
 for(const f of frames){
  const p=m.planFrame(f,cfg).policy
  const one=m.forwardAction(f,p.action,cfg)
  assert.equal(one.stage,'predicted')
  assert.deepEqual(p.value,one.oneStep)
  assert.deepEqual(p.bands,one.bands)
  for(const b of one.branches){
   const d=Math.pow(.5,b.response.duration/390)
   assert.equal(b.oneStep.lower,Math.min(d*b.value.lower,b.alternative?.lower?.turnover??Infinity))
   assert.equal(b.oneStep.upper,Math.max(d*b.value.upper,b.alternative?.upper?.turnover??-Infinity))
  }
  const alts=p.alternatives
  const scores=alts.map(a=>Math.max(0,...alts.filter(b=>b!==a).flatMap(b=>
   Object.keys(p.bands).map(k=>b.bands[k].upper-a.bands[k].lower))))
  assert.equal(p.regret,Math.min(...scores))
  assert.deepEqual(scores,alts.map(x=>x.regret))
  interval(p.value)
 }
})
test('world budget truncates only whole choices and recursive quotas never overrun',()=>{
 for(const f of frames.slice(0,6)){
  for(const limit of [1,60,200,1000]){
   const z=m.planFrame(f,{maxTransitions:22,maxWorldTicks:limit})
   const b=z.budget
   assert.ok(b.worldTicks<=limit&&b.calls<=b.used&&b.used<=22)
   if(limit===1)assert.equal(z.stage,'observe')
   if(z.policy.action){
    const p=z.policy
    for(const a of p.alternatives)assert.deepEqual(Object.keys(a.bands),Object.keys(p.bands))
    for(const x of p.branches)if(x.ambiguous)assert.equal(x.child.action,null)
   }
  }
 }
})
test('old and optimized one-ply rankings are identical on the panel',()=>{
 for(const f of frames){
  const a=old.planFrame(f,cfg),b=optimized.planFrame(f,cfg)
  assert.deepEqual(b.policy.alternatives,a.policy.alternatives)
  assert.deepEqual(b.budget,a.budget)
 }
})

test('a second decision is generated from its own child, never from hidden labels',()=>{
 let edges=0
 for(const f of frames.slice(0,9)){
  const {policy:p}=m.planFrame(f,{maxDepth:2,maxCandidates:4,maxTransitions:64})
  for(const b of p.branches){
   if(!b.child.action)continue
   edges++
   assert.ok(!b.ambiguous&&b.state.controlReady)
   assert.equal(b.child.state,b.state)
   assert.equal(b.child.action.actor,b.state.selected)
   assert.ok(m.generateActions(b.state).some(a=>digest(a)===digest(b.child.action)))
   for(const next of b.child.branches){
    assert.equal(next.state.history.length,2)
    assert.equal(next.state.tick-f.tick,b.response.duration+next.response.duration)
    interval(next.child.value)
   }
  }
 }
 assert.ok(edges>0)
})

test('an active save remains possible without forcing the keeper to win',()=>{
 const cases=load('events').rows.filter(r=>r.activeAt&&r.gkTouch)
 assert.ok(cases.length>=3)
 for(const r of cases){
  let i=r.i-1,f=read({...r,i})
  while(f.tick===r.t)f=read({...r,i:--i})
  const s=m.initialState(f)
  const branches=m.transitionAction(s,{actor:s.selected,family:'wait',duration:1})
  assert.ok(branches.some(b=>b.response.save?.basis==='observed-dive'))
  assert.ok(branches.some(b=>!b.response.save))
 }
})

