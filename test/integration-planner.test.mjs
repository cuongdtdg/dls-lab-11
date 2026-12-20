import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {ArchitecturalActuator} from '../src/actuator-architectural.mjs'
import {Tape,tapes} from '../src/replay.mjs'
import {snapshot} from '../engine/index.mjs'
import {Runner,rankedChoices,tacticalChoice} from '../src/runner.mjs'
import {controlIdentity} from '../src/control-core.mjs'
import {PlanningLoop} from '../src/planning-loop.mjs'
import {commandIssue,goalIssue,issueGoal} from '../src/strategy-gate.mjs'
import {prioritize} from '../src/offense.mjs'

const tape=new Tape('g6'),b=tape.bytes(tape.find(2374))
tape.close()
const f=snapshot(b),id=controlIdentity(f)
const sample=(ms,tick=f.tick)=>({frame:{...f,tick},ms,diag:{epoch:0}})
const best={family:'groundPass',receiver:7,key:'B',deg:46,n:10,to:[2,4]}
function result(job,choice=best){
 const {index,at,identity,epoch,generation}=job
 return {job:job.job,generation,plan:{index,at,identity,epoch,generation,tick:f.tick+index,
  id:f.selected,owner:f.owners[0],att:f.att,best:choice}}
}
class Mock extends EventEmitter{
 sent=[]
 postMessage(m){this.sent.push(m)}
 finish(i,choice){this.emit('message',result(this.sent[i],choice))}
 terminate(){}
}
function setup(planner='incremental'){
 let t=0
 const events=[],gates=[],workers={}
 const loop=new PlanningLoop({planner,log:(k,v)=>events.push({k,...v}),decision:(_,g)=>gates.push(g),
  now:()=>t,create:role=>workers[role]=new Mock(),fatal:assert.fail})
 function send(i,at=i*17){
  t=at;loop.observe(sample(t,f.tick+i));loop.submit(b,i,i===1)
 }
 return {loop,events,gates,send,clock:x=>t=x,...workers}
}

test('slow search cannot block steering or publish a control command',()=>{
 const {loop,send,fast,strategy,gates,clock}=setup()
 send(0);fast.finish(0)
 send(1);send(2);send(3)
 assert.equal(fast.sent.length,2)
 fast.finish(1)
 assert.equal(fast.sent[2].index,3)
 fast.finish(1)
 assert.equal(loop.lanes.fast.box.active.index,3)
 fast.finish(2)
 assert.equal(gates.length,3)
 assert.equal(strategy.sent.length,1)
 clock(90);strategy.finish(0)
 assert.equal(loop.plan.index,3)
 assert.equal(loop.goal.at,0)
 assert.equal(loop.goal.receiver,7)
 for(const field of ['key','deg','n'])assert(!(field in loop.goal))
 assert.equal(strategy.sent[1].index,3)
 send(5,91)
 assert.equal(fast.sent.at(-1).at,91)
 assert.equal(fast.sent.at(-1).goal.at,0)
 clock(147);fast.finish(3)
 assert.equal(gates.at(-1).why,'expired')
 assert.equal(loop.plan,null)
})
test('handoff and commit cancel pending work without freeing a busy worker',()=>{
 const {loop,send,fast,strategy,gates,events}=setup()
 send(0);send(1)
 loop.observe({...sample(21),frame:{...f,selected:7}})
 strategy.finish(0);fast.finish(0)
 assert.equal(loop.goal,null)
 assert.equal(gates.at(-1).why,'context')
 assert.equal(events.find(x=>x.k==='strategy-result').accepted,false)
 assert.equal(fast.sent.length,1)
 send(2);loop.feedback({commit:{basis:f.tick},epoch:0})
 loop.submit(b,2,false)
 assert(fast.sent.at(-1).commit)
 assert.equal(strategy.sent.length,2)
 strategy.finish(1);fast.finish(1)
 assert.equal(loop.plan,null)
 assert.equal(loop.goal,null)
 assert(fast.sent.at(-1).commit)
 send(3);assert.equal(fast.sent.at(-1).index,3)
})
test('strategy failure leaves the fast lane live and legacy has one worker',()=>{
 const {loop,send,fast,strategy}=setup()
 send(0);strategy.emit('error',Error('test'));fast.finish(0)
 send(1);fast.finish(1)
 assert.equal(loop.plan.index,1)
 assert.equal(strategy.sent.length,1)
 assert.equal(setup('legacy').strategy,undefined)
})
test('independent tick, wall, goal and actuation deadlines',()=>{
 const base=result({index:0,at:0,identity:id,epoch:0,generation:3}).plan
 const goal=issueGoal(base,3)
 assert.equal(goalIssue(goal,f,0,3,90),null)
 assert.equal(goalIssue(goal,f,0,3,250),'expired')
 assert.equal(goalIssue(goal,{...f,tick:f.tick+15},0,3,20),'expired')
 const s={...sample(220,f.tick+12),identity:id}
 const p={...base,goal,guided:true,at:220,tick:s.frame.tick}
 assert.equal(commandIssue(p,s,223,3,goal),null)
 assert.equal(commandIssue(p,s,223,3,{...goal,receiver:8}),'superseded')
 assert.equal(commandIssue(p,s,250,3,goal),'goal-ended')
 assert.equal(commandIssue({...p,best:{...best,latest:s.frame.tick-1}},s,225,3,goal),'contact-deadline')
 assert.equal(commandIssue({...p,tick:s.frame.tick-5},s,223,3,goal),'context')
})
test('winner identity and backed value survive colliding headings, wait and queued are passive',()=>{
 const a={family:'groundPass',deg:37,receiver:2,n:5,target:[1,2]}
 const win={...a,receiver:8,n:17}
 const value={lower:-.3,upper:.5}
 const rows=rankedChoices({action:win,value,root:{entries:[{action:a},{action:win,result:{oneStep:0}}]}})
 assert.equal(rows[0].target,8);assert.equal(rows[0].n,17)
 assert.equal(rows[0].interval,value)
 for(const family of ['wait','queued']){
  const z=tacticalChoice({family,key:'A',n:7,deg:0})
  assert.equal(z.deg,undefined);assert.equal(z.key,undefined)
  assert.equal(issueGoal({best:z},1),null)
 }
 const shot=tacticalChoice({...a,family:'shot',receiver:undefined})
 assert(shot.shot&&shot.key==='A'&&shot.intended==='shot'&&shot.aimPoint===a.target)
 for(const support of [true,false])assert.equal(tacticalChoice({family:'cover',support}).secondary,support)
})
test('progress, pressure escape, reset and finish compete on feasible outcomes',()=>{
 const drive={safe:true,to:[0,3],progress:3,net:3,time:30,lines:0,floor:.2,
  slack:[9,10],space:{turnDebt:[0,0],turn:0},horizon:{value:.2}}
 const reset={...drive,key:'B',receiver:4,progress:-5,net:-5,floor:-.1}
 const pass={...drive,key:'B',receiver:7,net:5,lines:1}
 const shot={...drive,shot:true,yaw:{reserve:2},robust:true}
 const pick=rows=>{prioritize(rows,null,{base:[0,0]});return rows[0]}
 assert.equal(pick([reset,drive]),drive)
 assert.equal(pick([reset,{...drive,safe:false},pass]),pass)
 assert.equal(pick([reset,{...drive,safe:false}]),reset)
 assert.equal(pick([pass,shot,drive]),shot)
 const rows=[drive,{...pass,safe:false}]
 assert.equal(prioritize(rows,best,{base:[0,0]}),undefined)
 assert.equal(rows[0],drive)
})
test('both real threads return independent records and only fast becomes executable',async()=>{
 const ready=Promise.withResolvers(),seen=new Set()
 function track(k){seen.add(k);if(seen.size===3)ready.resolve()}
 const loop=new PlanningLoop({planner:'incremental',now:()=>0,
  log:(k,v)=>{if(k==='strategy-error')ready.reject(Error(v.why));if(k==='strategy-result')track(k)},
  decision:(r,g)=>{assert(g.accepted);assert(r.plan.best);track('fast')},
  dashboard:(v,g)=>{assert.equal(v.plan.index,g.index);track('view')},fatal:ready.reject})
 const timer=setTimeout(()=>ready.reject(Error('worker timeout')),8000)
 try{
  assert.notEqual(loop.lanes.fast.worker.threadId,loop.lanes.strategy.worker.threadId)
  loop.observe(sample(0));loop.submit(b,0,true)
  await ready.promise
  assert.equal(loop.plan.source,'fast')
  assert.equal(loop.plan.planner,'incremental')
  const legacy=new Runner().consume({b,identity:id,epoch:0,at:0})
  assert.equal(legacy.plan.planner,'legacy')
 }finally{clearTimeout(timer);await loop.close()}
})

const capture='live-1797736846879'
test('recorded continuous attack passes the measured-angle gate before a virtual A DOWN',
 {skip:!tapes.includes(capture)},()=>{
 const tape=new Tape(capture),fast=new Runner(),events=[],sent=[]
 let ms=0,last
 const c=new ArchitecturalActuator({writable:()=>true,input:()=>({
   send:b=>sent.push([b[0],b[1]]),close(){}
 })},(type,v)=>events.push({type,...v}),()=>ms)
 try{
  const start=tape.find(2118)
  assert(start>=0)
  for(let i=start;i<tape.n;i++){
   const f=tape.at(i)
   if(f.tick>2138)break
   ms+=17
   const s={frame:f,ms,dt:1,ready:true,usable:true,diag:{epoch:0,interval:17,backlog:0}}
   if(f.tick===2131)c.arm(s)
   if(f.tick>2131)c.tick(s,last)
   last=fast.consume({b:tape.bytes(i),at:ms,identity:controlIdentity(f),epoch:0,index:i,
    generation:0,guidedMode:true}).plan
  }
  assert(!events.some(e=>e.type==='architecture-fault'))
  const checks=events.filter(e=>e.type==='preflight'),commits=events.filter(e=>e.type==='commit')
  assert.equal(checks.length,1)
  assert.equal(checks[0].blocked,null)
  assert.equal(commits.length,1)
  assert.equal(commits[0].index,checks[0].index)
  assert.equal(commits[0].key,'A')
  assert.equal(commits[0].n,8)
  assert.notEqual(commits[0].deg,checks[0].deg)
  assert.equal(checks[0].deg,tape.at(tape.find(commits[0].tick)).angle*360/16384)
  assert.equal(sent.filter(([lane,edge])=>lane===1&&edge===1).length,1)
 }finally{c.stop('test');tape.close()}
})

test('strategy only requests a receiver, and measured preflight detects a changed receiver',
 {skip:!tapes.includes(capture)},async()=>{
 const {recheck}=await import('../src/recheck.mjs')
 const tape=new Tape(capture)
 try{
  const i=tape.find(1085),f=tape.at(i)
  const input={b:tape.bytes(i),index:i,at:100,epoch:0,identity:controlIdentity(f),generation:1,guidedMode:true}
  const plan=new Runner().consume(input).plan
  const z=plan.best
  assert(z.receiver!=null)
  assert.equal(recheck(f,z,z.deg).why,null)
  assert.equal(recheck(f,{...z,receiver:z.receiver+1},z.deg).why,'recipient')
  const goal=issueGoal({...plan,at:10,tick:f.tick-5,best:{family:'groundPass',receiver:z.receiver,
   key:'B',deg:0,n:30,to:z.to}},1)
  const next=new Runner().consume({...input,goal}).plan
  assert.equal(next.goal.at,10)
  assert.equal(next.at,100)
  assert.equal(next.best.receiver,z.receiver)
  assert.notEqual(next.best.n,30)
  assert.notEqual(next.best.deg,0)
 }finally{tape.close()}
})

test('real search and fast defense agree on a helper beyond the response horizon',
 {skip:!tapes.includes(capture)},()=>{
 const t=new Tape(capture)
 try{
  const i=t.find(614),input={b:t.bytes(i),at:100,index:i,generation:1,epoch:0}
  const p=new Runner().consume({...input,planner:'incremental'}).plan
  assert.equal(p.advisor.defense.supportBlock,'helper-too-late')
  assert.equal(p.best.family,'cover')
  assert(p.choices.every(z=>!z.secondary))
  const goal=issueGoal({...p,best:{...p.best,secondary:true}},1)
  const q=new Runner().consume({...input,guidedMode:true,goal}).plan
  assert.equal(q.declined,'helper-too-late')
  assert.equal(q.best.secondary,false)
 }finally{t.close()}
})
test('queued button invalidates work even if it clears before the search returns',()=>{
 const {loop,send,fast,strategy,gates}=setup()
 send(0)
 const queued={...f,head:Buffer.from(f.head)}
 queued.head[25744]=105
 loop.observe({...sample(15),frame:queued})
 assert(loop.buffered)
 loop.submit(b,1,false)
 send(2)
 strategy.finish(0);fast.finish(0)
 assert.equal(gates[0].why,'context')
 assert.equal(loop.goal,null)
 assert.equal(fast.sent[1].index,2)
})

test('a constrained expansion on a measured attack examines the clear drive before a failed nominal shot',
 {skip:!tapes.includes(capture)},async()=>{
 const {createIncrementalPlanner}=await import('../src/incremental-planner-16.mjs')
 const t=new Tape(capture)
 try{
  const f=t.at(t.find(2046))
  const result=createIncrementalPlanner().plan(f,{maxExpansions:1})
  assert(result.root.actions.some(x=>x.action.family==='shot'))
  assert.equal(result.action.family,'carry')
  assert.equal(result.action.actor,f.selected)
 }finally{t.close()}
})
