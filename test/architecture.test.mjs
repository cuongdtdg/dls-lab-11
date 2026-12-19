import test from 'node:test'
import assert from 'node:assert/strict'
import {Tape} from '../src/replay.mjs'
import {StateEstimator,IntentArbiter,ControlCore,controlIdentity} from '../src/control-core.mjs'
import {ArchitecturalActuator} from '../src/actuator-architectural.mjs'

const read=(name,tick)=>{
 const tape=new Tape(name),i=tape.find(tick),f=tape.at(i);tape.close();return f
}
const sample=(f,ms,dt=1,ready=true,epoch=0)=>{f.devUs=ms*1000;return {frame:f,ms,dt,ready,usable:ready,diag:{epoch,interval:16,backlog:0}}}
const plan=(f,best)=>({epoch:0,identity:controlIdentity(f),tick:f.tick,at:0,best})

test('estimator keeps domains separate and classifies handoff, gap, repeat and phase',()=>{
 const a=read('j4',35947),b=read('j4',35948),c=read('j4',35950),d=read('j4',35949),p=read('j4',35954)
 const e=new StateEstimator()
 assert.equal(e.observe(sample(a,0)).quality,'fresh')
 assert.equal(e.observe(sample(b,16)).quality,'fresh')
 d.selected=(d.selected+1)%12
 assert.equal(e.observe(sample(d,32)).quality,'handoff')
 c.tick=d.tick+5
 assert.equal(e.observe(sample(c,48,2,false)).quality,'gap')
 assert.equal(e.observe(sample(c,64,0,false)).quality,'repeat')
 p.phase=3
 assert.equal(e.observe(sample(p,80)).quality,'phase')
})

test('arbiter changes action intent while preserving steering intent',()=>{
 const f=read('j4',35947),e=new StateEstimator(),a=new IntentArbiter()
 const q=e.observe(sample(f,0))
 const x=a.submit(q,{epoch:0,identity:controlIdentity(f),tick:f.tick,at:0,best:{kind:'Dẫn bóng',deg:20,to:[0,1]}})
 assert(x.steering&&x.action===null)
 const y=a.submit(q,{epoch:0,identity:controlIdentity(f),tick:f.tick,at:0,best:{kind:'Chuyền sệt',key:'B',n:8,receiver:5,deg:40,to:[0,1]}})
 assert.equal(y.steering.angle,40)
 assert.equal(y.action.key,'B')
 assert.equal(y.actionProposal.key,'B')
 const repeat=a.submit(q,{epoch:0,identity:controlIdentity(f),tick:f.tick,at:0,best:{kind:'Chuyền sệt',key:'B',n:8,receiver:5,deg:40,to:[0,1]}})
 assert.equal(repeat.actionProposal,null)
 const z=a.onQuality({...q,quality:'handoff'})
 assert.equal(z.releaseAction,true)
 assert.equal(z.holdSteering,true)
})

test('architectural actuator does not lift slot zero during a tactical handoff',()=>{
 const f=read('j4',35947),sent=[],events=[]
 Object.assign(f,{mag:0,mask:0,touch:0,power:0,angle:-1})
 let t=0
 const bridge={writable:()=>true,input:()=>({send:b=>sent.push([b[0],b[1]]),close(){}})}
 const a=new ArchitecturalActuator(bridge,(k,v)=>events.push([k,v]),()=>t)
 let s=sample(f,0)
 a.arm(s)
 const move=(deg,switched=false)=>{t+=20;const next=read('j4',35947+Math.floor(t/20));next.mag=f.mag;next.angle=f.angle;if(switched)next.selected=(next.selected+1)%12;s=sample(next,t,1,true);a.tick(s,{epoch:0,identity:controlIdentity(next),tick:next.tick,at:t-1,best:{kind:'Dẫn bóng',deg,to:[0,1]}})}
 move(180);f.mag=16384;f.angle=8192;move(180)
 move(90,true);move(90)
 assert.equal(sent.filter(x=>x[0]===0&&x[1]===3).length,0)
 assert.equal(a.io.held.has(0),true)
 a.stop('test')
})

test('control core emits a hard release only for unsafe domains',()=>{
 const f=read('j4',35947),core=new ControlCore()
 let d=core.update(sample(f,0),null)
 assert.equal(d.transition.hard,false)
 const g={...f,phase:3}
 d=core.update(sample(g,20),null)
 assert.equal(d.estimate.quality,'phase')
 assert.equal(d.transition.hard,true)
 assert.equal(d.steering,null)
})

function fixture(defense=false){
 const f=read('j4',35947),events=[],sent=[]
 Object.assign(f,{mask:0,touch:0,mag:0,power:0,angle:-1,att:!defense,owners:[defense?12:f.selected]})
 f.head.writeInt32LE(0,25776)
 let t=0
 const a=new ArchitecturalActuator({writable:()=>true,input:()=>({send:b=>sent.push([b[0],b[1]]),close(){}})},
  (k,v)=>events.push({type:k,...v}),()=>t)
 a.arm(sample(f,0))
 const go=(best,ms=17,dt=1,ready=true)=>{
   t+=ms;f.tick+=dt
   const s=sample(f,t,dt,ready)
   s.diag.interval=ms
   s.frame.devUs+=900000000
   a.tick(s,best?{...plan(f,best),stage:!f.att?'defend':'carry',at:t}:null)
   assert(!events.some(x=>x.type==='architecture-fault'))
 }
 go({deg:180},50);go({deg:180},32)
 assert.deepEqual(sent,[[0,1],[0,2]])
 f.mag=16384;f.angle=8192
 return {a,go,f,sent,events}
}

for(const [i,key] of [...'ABC'].entries())test(key+' locks only after alignment, observes power, ignores replacement and queued replay',()=>{
 const {a,go,f,sent,events}=fixture()
 const z={key,deg:180,n:6,kind:'test'}
 go(z)
 assert.equal(a.feedback().stage,'charging')
 f.mask=f.touch=1<<i;f.power=2
 go({deg:90,key:'B',n:1})
 assert.deepEqual(sent.at(-1),[i+1,1])
 assert.equal(a.charge.key,key)
 f.power=6;go(null)
 assert.deepEqual(sent.at(-1),[i+1,3])
 f.power=f.touch=f.mask=0
 f.head[25740+8*i+4]=105
 go(z);go(z)
 assert.equal(a.feedback().stage,'buffered')
 assert.equal(events.filter(e=>e.type==='commit').length,1)
 assert.equal(events.filter(e=>e.type==='commit-end'&&e.why==='power').length,1)
 assert(a.io.held.has(0))
 a.stop()
})
test('press without charge, handoff to support and hard shutdown own distinct contacts',()=>{
 const {a,go,f,sent,events}=fixture(true)
 go({deg:180,key:'B'})
 assert.equal(a.feedback().stage,'press')
 f.mask=f.touch=2
 go({deg:180,secondary:true})
 assert.deepEqual(sent.at(-1),[2,3])
 f.mask=f.touch=0
 go({deg:180,secondary:true})
 assert.equal(a.feedback().stage,'support')
 f.head.writeInt32LE(9,25776);go({deg:180,secondary:true})
 assert(events.some(e=>e.type==='support-accepted'))
 assert(!events.some(e=>e.type==='commit'))
 f.phase=7;go(null)
 assert.deepEqual(sent.slice(-3),[[3,1],[3,3],[0,3]])
 assert(!a.io.active)
})
test('late feedback during unready, no replay across gap, bounded expiry',()=>{
 const {a,go,events,sent}=fixture()
 go(null,201,1,false)
 assert(events.some(e=>e.type==='rt-matched'&&e.late))
 go({deg:90,key:'C',n:5},20,3,false)
 assert.deepEqual(sent,[[0,1],[0,2]])
 go({deg:90},17)
 assert.deepEqual(sent.at(-1),[0,2])
 go(null,351,1,false)
 assert.equal(a.io.active,false)
 assert.deepEqual(sent.at(-1),[0,3])
})
test('fresh samples cannot renew a missing planner indefinitely',()=>{
 const {a,go,sent}=fixture()
 go({deg:180})
 for(let i=0;i<22;i++)go(null)
 assert.deepEqual(sent,[[0,1],[0,2],[0,3]])
 assert(!a.io.active)
})
test('an echo with the wrong angle is not accepted as late feedback',()=>{
 const {a,go,f,events}=fixture()
 f.angle=4096;go(null,201,1,false)
 assert(events.some(e=>e.type==='rt-timeout'))
 assert(!a.io.active)
})
test('a repeat does not start a kick and a rollback releases the contact',()=>{
 const {a,go,sent}=fixture()
 go({deg:180})
 go({deg:180,key:'A',n:10},17,0,false)
 assert.equal(sent.length,2)
 go(null,17,-1,false)
 assert(!a.io.active)
})
test('missing direction confirmation and a superseded aim never commit the original button',()=>{
 const {go,f,a,events}=fixture()
 go({deg:90,key:'A',n:5})
 f.angle=4096
 go({deg:90,key:'C',n:8})
 assert.deepEqual(events.filter(e=>e.type==='commit').map(e=>e.key),['C'])
 go(null,33,2,false)
 assert(!a.charge)
 assert(a.io.held.has(0))
 a.stop()
})


test('only previous releases adjust the next power target and the measured angle overrides requested aim',async()=>{
 const {ReleaseTiming,predictEdge}=await import('../src/control-core.mjs')
 const f=read('j4',35947)
 f.angle=70;f.mag=16384
 const off=25740+8
 f.head[off]=1;f.head[off+1]=8
 const e=new StateEstimator().observe(sample(f,0)),z={deg:1.585,key:'B'}
 const m=new ReleaseTiming()
 assert.equal(m.project(e,z).power,8)
 const ack={edge:'up',why:'power',power:9,readPower:10,tick:104,from:102}
 m.observe({...ack,late:true});m.observe({...ack,readPower:0})
 assert.equal(m.samples.length,1)
 m.observe(ack);m.observe(ack)
 assert.deepEqual(m.project(e,z),{ticks:2,power:9,left:105,aim:8262})
 assert.equal(predictEdge(e,z,'hold').aim,8262)
 assert.equal(e.control.queues.B.power,8)
})
test('do not start a charge that cannot complete within the live budget',()=>{
 const {go,a,events}=fixture()
 a.io.until=160
 go({deg:180,key:'B',n:9})
 assert(!events.some(x=>x.type==='commit'))
 a.stop()
})

test('interception uses recorded pose end and drift while an explicit amplitude wins',async()=>{
 const {steeringTarget}=await import('../src/control-core.mjs')
 const f=read('j4',35947),p=f.players[f.selected]
 const z={intercept:true,eta:p.delay+30,to:[0,0],deg:0}
 const x=steeringTarget(f,z)
 assert.equal(x.drift,18.5)
 assert.equal(x.reach,43320)
 assert(Math.abs(x.angle-76.39646)<.00001)
 assert.deepEqual(steeringTarget(f,{...z,amount:.45}),{angle:0,amount:.45})
})
test('changing task, identity or epoch quarantines the previous plan',()=>{
 const f=read('j4',35947),core=new ControlCore()
 const old=plan(f,{deg:170,key:'C',n:12})
 core.update(sample(f,0),old)
 f.players[f.selected].task++
 f.tick++
 let d=core.update(sample(f,16),old)
 assert.equal(d.estimate.quality,'handoff')
 assert(!d.fresh&&!d.action)
 f.players[f.selected].task--
 f.tick++
 d=core.update(sample(f,32,1,true,1),old)
 assert.equal(d.estimate.quality,'resync')
 assert(!d.action)
 f.tick++
 d=core.update(sample(f,48,1,true,1),old)
 assert(!d.fresh&&!d.action)
})
test('silent input watchdog drops actions before releasing joystick',()=>{
 const f=read('j4',35947)
 Object.assign(f,{mask:0,touch:0,mag:0,power:0,angle:-1})
 let t=0
 const a=new ArchitecturalActuator({writable:()=>true,input:()=>({send(){},close(){}})},()=>{},()=>t)
 a.arm(sample(f,0))
 let s
 for(t of [50,82,99]){
   f.tick++
   if(t===99){f.mag=16384;f.angle=8192}
   s=sample(f,t)
   a.tick(s,{...plan(f,{deg:180,key:'B',n:10}),at:t})
 }
 assert(a.charge)
 t+=90;a.watch(s)
 assert(!a.charge&&a.io.held.has(0))
 t+=270;a.watch(s)
 assert(!a.io.active&&!a.io.held.size)
})
test('expired precharge may keep steering but never presses a button',()=>{
 const {a,go,f,events}=fixture()
 const z={deg:180,n:4,key:'B',kind:'Một chạm',latest:f.tick}
 go(z)
 assert(!events.some(e=>e.type==='commit'))
 assert(a.io.held.has(0))
 go({...z,latest:f.tick+1})
 assert.equal(events.filter(e=>e.type==='commit').length,1)
 a.stop()
})
