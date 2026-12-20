// Read-only wall-clock playback. There is no input transport in this harness.
import fs from 'node:fs'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {Tape,S} from '../src/replay.mjs'
import {Monitor} from '../engine/core/dls-lab/src/state.mjs'
import {snapshot,Timeline} from '../engine/index.mjs'
import {ControlCore} from '../src/control-core.mjs'
import {PlanningLoop} from '../src/planning-loop.mjs'
import {LIMITS} from '../adapter/continuous.mjs'

const tape=new Tape('live-1797736846879')
const windows=[[572,657],[1555,1678],[2046,2143]]
const wait=async loop=>{
 const until=performance.now()+5000
 while(Object.values(loop.lanes).some(l=>l.box.active)){
  if(performance.now()>until)throw Error('worker stalled')
  await sleep(5)
 }
}
const errors=[]
let report
const loop=new PlanningLoop({planner:'incremental',fatal:why=>errors.push(why),
 dashboard:()=>{},log:(k,v)=>{
  if(k==='strategy-error'||k==='dashboard-error')errors.push(v.why)
  if(k==='strategy-result'){
   report.strategy++
   if(v.accepted)report.goals++
  }
 },decision:({plan},gate)=>{
  report.fast++
  if(!gate.accepted)return
  assert(gate.age<=LIMITS.age)
  report.accepted++
  if(plan.guided)report.guided++
  if(plan.declined)report.declined[plan.declined]=(report.declined[plan.declined]??0)+1
 }})
try{
 for(const [start,end] of windows){
  const monitor=new Monitor(),timeline=new Timeline(),core=new ControlCore()
  report={start,end,own:0,free:0,opp:0,fast:0,accepted:0,strategy:0,goals:0,guided:0,ready:0,fresh:0,freshGuided:0,decisions:{},declined:{}}
  let prev,origin,first=true
  const offset=Buffer.alloc(8),i0=tape.find(start)
  assert(i0>=0)
  for(let i=i0;i<tape.n;i++){
   const b=tape.bytes(i),f=snapshot(b)
   if(f.tick>end)break
   fs.readSync(tape.fd,offset,0,8,i*S)
   const captured=offset.readDoubleLE()
   origin??=performance.now()-captured
   const due=origin+captured
   if(due>performance.now())await sleep(Math.ceil(due-performance.now()))
   const s=monitor.ingest(f,performance.now(),true)
   if(s.deferred||prev===f.tick)continue
   prev=f.tick
   assert(f.ok&&f.phase===1)
   const side=f.owners.length===0?'free':f.players[f.owners[0]].team===f.players[f.selected].team?'own':'opp'
   report[side]++
   const revision=timeline.push(f,start)
   if(revision.changes.includes('contact')&&f.code!==8)loop.invalidate('contact')
   const plan=loop.observe(s,first||revision.reset)
   first=false
   const d=core.update(s,plan,performance.now())
   if(s.ready){
    report.ready++
    if(d.fresh){
     report.fresh++
     if(plan.guided)report.freshGuided++
     const k=plan.tactic??plan.stage
     report.decisions[k]=(report.decisions[k]??0)+1
     assert.equal(plan.identity,d.estimate.control.identity)
    }
   }
   if(s.usable)loop.submit(b,i,i%6===0)
  }
  await wait(loop)
  assert.deepEqual(errors,[])
  assert(report.ready&&report.fast&&report.strategy&&report.fresh)
  console.log(JSON.stringify(report))
 }
}finally{tape.close();await loop.close()}
