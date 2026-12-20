import {Capture} from './src/capture.mjs'
import {signature} from './src/runner.mjs'
import {publish} from './src/dashboard.mjs'
import {Worker} from 'node:worker_threads'
import fs from 'node:fs'
import {Offline} from './adapter/offline.mjs'
import {Monitor} from './engine/core/dls-lab/src/state.mjs'
import {snapshot,Timeline} from './engine/index.mjs'
import {event} from './engine/frames.mjs'
import {ArchitecturalActuator} from './src/actuator-architectural.mjs'
import {controlIdentity as identity} from './src/control-core.mjs'
import {N} from './src/replay.mjs'
import {LIMITS} from './adapter/continuous.mjs'
import {acceptStrategyPlan,workerBusyForResult} from './src/strategy-gate.mjs'
const [mode,limit,flag,plannerArg='legacy']=process.argv.slice(2),seconds=Number(limit)
const planner=plannerArg==='incremental'?'incremental':'legacy'
if(!['training','offline22'].includes(mode)||!Number.isInteger(seconds)||seconds<1||seconds>900||!['watch','play'].includes(flag))throw Error('node live.mjs training|offline22 1..900 watch|play [legacy|incremental]')
const count=mode==='training'?12:22,auto=flag==='play'
const dir=new URL('./evidence/',import.meta.url),file=x=>new URL(x,dir)
const session=Date.now(),prefix='live-'+session
const logFile=fs.createWriteStream(file(prefix+'.ndjson'),{flags:'wx'})
const lock=file('session.lock')
fs.writeFileSync(lock,String(session),{flag:'wx'})
const capture=new Capture(file(prefix+'.raw'))
const bridge=new Offline(),monitor=new Monitor(),timeline=new Timeline(),worker=new Worker(new URL('./src/worker.mjs',import.meta.url))
let reader,hold=Buffer.alloc(0),current,plan,started=0,done=false,lastCheck,busy=false,next,lastView=0,until=0,verified=false,frames=0
const start=performance.now(),now=()=>performance.now()
const stats={session,mode,planner,auto,seconds,active:0,ready:0,frames:0,proposals:0,expired:0,strategyStale:0,skips:0,matched:0,timeout:0,commit:0,shots:0,stages:{},events:{}}
const recent=[]
let minPlanTime=0,supportSince
function log(type,info={}){
 if(type==='support')supportSince=info.on?info.tick:undefined
 if(type==='rt-closed')supportSince=undefined
 const r={ms:Math.round(now()-start),type,...info}
 if(!logFile.writableEnded)logFile.write(JSON.stringify(r)+'\n')
 if(['commit','rt-matched','rt-timeout','contact','rt-closed','reject','support','support-accepted','withdraw-pressure','commit-end'].includes(type)){
  recent.unshift([r.tick,type,r.kind??r.lane??r.reason??r.code??r.why??r.on]);recent.length=Math.min(recent.length,9)
 }
 if(type==='rt-matched')stats.matched++
 if(type==='commit-end'&&info.why!=='power'||
    type==='rt-matched'&&info.edge==='up'&&info.power>0&&info.readPower!==info.power){
  feedback({epoch:current?.diag.epoch,invalid:{basis:info.basis,key:info.key??info.lane}})
 }
 if(type==='rt-timeout')stats.timeout++
 if(type==='commit'){
  stats.commit++
  const {basis,tick,id,key,n,deg,receiver}=info
  feedback({epoch:current?.diag.epoch,commit:{basis,tick,id,key,n,deg,receiver}})
 }
 if(type==='rt-matched'&&r.late)stats.late=(stats.late??0)+1
 if(type==='rt-closed'&&['ack-timeout','channel','fault'].includes(r.reason))setImmediate(()=>finish(r.reason))
}
const control=new ArchitecturalActuator(bridge,log)
function feedback(input){
 log('feedback',{input})
 worker.postMessage(input)
}
function work(item){
 busy=true
 const {b,show,...input}=item
 log('dispatch',{input})
 worker.postMessage(item)
}
worker.on('error',e=>finish(e.message))
worker.on('message',r=>{
 if(done)return
 if(r.error){
  if(r.planner==='incremental'){
   busy=false;log('strategy-error',{why:r.error})
   if(next){const item=next;next=null;work(item)}
   return
  }
  return finish(r.error)
 }
 // Keep the mailbox occupied between the fast fallback and the strategic
 // result. The previous inverse assignment released it on the fallback,
 // allowing a new frame to start another slow search before this one ended.
 busy=workerBusyForResult(r.intermediate)
 const candidatePlan=r.plan
 const strategic=!r.intermediate&&r.planner==='incremental'
 const gate=strategic?acceptStrategyPlan(plan,candidatePlan,now(),LIMITS.age):
  {plan:candidatePlan,accepted:true,reason:'fast'}
 const staleStrategy=strategic&&!gate.accepted
 if(staleStrategy)stats.strategyStale++
 plan=gate.plan
 if(staleStrategy)log('strategy-stale',{tick:candidatePlan.tick,age:gate.elapsed})
 stats.proposals++
 if(now()-plan.at>55)stats.expired++
 stats.stages[plan.stage]=(stats.stages[plan.stage]??0)+1
 const best=plan.best
 log('decision',{
  index:plan.index,signature:signature(plan),intent:plan.intent,options:r.slate,excluded:r.audit,
  tick:plan.tick,stage:plan.stage,compute:plan.ms,age:now()-plan.at,
  kind:best?.kind,id:plan.id,deg:best?.deg,to:best?.to,
  margin:best?.margin,why:best?.reason,key:best?.key,target:best?.receiver,
  regret:best?.regret,slack:best?.slack,cut:plan.cut,follow:best?.follow,
  campaign:plan.campaign,timing:best?.timing,when:best?.when,origin:best?.origin,
  checks:plan.checks,strategy:plan.strategy,advisor:plan.advisor,chain:best?.chain,
  objective:best?.objective,cycle:best?.cycle,net:best?.net,finishing:plan.finishing,
  assist:best?.assist,requested:best?.target,gap:best?.minGap,point:best?.aimPoint,
  helper:best?.helper,support:best?.support,helperSource:best?.helperSource,pressure:best?.pressure,
  second:best?.second,exposed:best?.exposed,maintain:best?.maintain,trajectory:best?.trajectory,
  rejected:plan.field?.rejected
 })
 if(r.view){
  const payload={...r.view,live:{session,at:Date.now(),status:control.io.active?'play':'watch',stats,recent,execution:control.feedback(),diag:current?.diag}}
  if(!publish(file,payload)){
   stats.skippedViews=(stats.skippedViews??0)+1
   if(stats.skippedViews%60===1)log('dashboard-busy',{skipped:stats.skippedViews})
  }
 }
 if(r.intermediate)return
 if(next){const item=next;next=null;work(item)}
})
function frame(b){
 const ms=now(),f=snapshot(b),prev=current?.frame
 const index=capture.add(b,ms)
 const s=monitor.ingest(f,ms,true)
 stats.frames++;frames++
 if(frames===1||prev?.phase!==f.phase||frames%300===0)console.log('tick',f.tick,'phase',f.phase,'active',f.count,'ready',stats.ready,'moves',stats.matched)
 if(s.deferred)return
 current=s
 if(f.phase!==prev?.phase)log('phase',{tick:f.tick,phase:f.phase,n:f.count})
 if(control.io.active&&control.io.pending.size)log('echo',{tick:f.tick,mask:f.mask,touch:f.touch,press:f.head[25769],angle:f.angle,mag:f.mag})
 if(f.ok&&f.phase===1&&f.count!==count)return finish('wrong-mode')
 if(f.phase!==1||!f.ok||!f.ground||f.count!==count){
  control.stop('phase');plan=next=null;timeline.reset();return
 }
 if(prev?.tick===f.tick&&prev.phase===f.phase&&!s.changed.length){
  if(auto&&control.io.active)control.tick(s,null)
  return
 }
 const us=f.players[f.selected].team,sign=f.sign[us]
 if(f.tick%3===0||prev?.owners.join()!==f.owners.join()||f.selected!==prev?.selected){
  const owner=f.owners.length===1?f.owners[0]:null
  const near=Math.min(...f.players.filter(p=>p.active&&p.team!==us).map(p=>Math.hypot(p.x-f.ball[0],p.y-f.ball[1])))/32768
  log('state',{tick:f.tick,sign,us,selected:f.selected,owner,ours:owner==null?null:f.players[owner].team===us,
    x:f.ball[0]/32768,y:sign*f.ball[1]/32768,h:f.ball[2]/32768,near})
 }
 const revision=timeline.push(f,session)
 if(!revision.reset&&event(prev,f)){
  const c=f.code
  stats.events[c]=(stats.events[c]??0)+1
  if(c===2)stats.shots++
  log('contact',{tick:f.tick,id:f.who,ours:f.players[f.who]?.team===us,code:c,ball:f.ball.slice(0,6)})
 }
 if(revision.reset){plan=next=null;minPlanTime=ms}
 if(revision.changes.length)log('change',{tick:f.tick,events:revision.changes})
 if(!started){started=ms;console.log('START',mode,flag)}
 stats.active++
 if(s.ready)stats.ready++
 if(auto&&!control.io.active&&now()<started+seconds*1000-1&&s.ready&&!f.mag&&!f.mask&&!f.power&&!f.touch&&bridge.writable()){
  control.arm(s,started+seconds*1000);minPlanTime=ms;log('armed',{tick:f.tick})
 }
 if(auto&&control.io.active){
  const io=control.io
  if(io.held.has(0)&&io.steered){
   stats.stickSamples=(stats.stickSamples??0)+1
   if(!f.mag)log('zero-held',{tick:f.tick,id:f.selected,age:ms-io.centerTime})
  }
  control.tick(s,plan?.at>=minPlanTime?plan:null)
 }
 if(!s.usable)return
 const item={index,b:Buffer.copyBytesFrom(b),at:ms,epoch:s.diag.epoch,identity:identity(f),supportSince,planner,show:ms-lastView>=90}
 if(item.show)lastView=ms
 if(!busy)work(item)
 else{if(next)stats.skips++;item.show||=next?.show;next=item}
}
let timer,checking=false,connecting=true,abort
async function finish(why){
 if(done)return
 if(connecting){abort=why;return}
 done=true;clearInterval(timer);control.stop(why);reader?.kill();worker.terminate()
 stats.stop=why;stats.elapsed=started?Math.round(now()-started):0
 stats.diag=current?.diag
 try{await bridge.close();stats.cleaned=true}catch(e){stats.cleanupError=e.message;process.exitCode=1}
 stats.capture=await capture.close()
 log('summary',stats);logFile.end()
 fs.writeFileSync(file(prefix+'.json'),JSON.stringify(stats,null,2))
 fs.unlinkSync(lock)
 console.log(JSON.stringify(stats))
 if(!started||!['limit','manual'].includes(why))process.exitCode=1
}
process.on('SIGINT',()=>finish('manual'))
process.on('SIGTERM',()=>finish('manual'))
process.on('uncaughtException',e=>{console.error(e);finish(e.message)})
try{
 await bridge.connect()
 connecting=false
 if(abort)await finish(abort)
 verified=true
 if(!done){
  console.log('OFFLINE',session,mode,flag)
  log('offline',{session,mode,auto,verified})
  reader=bridge.read();reader.stderr.resume()
  reader.once('error',e=>finish(e.message));reader.once('close',()=>finish('reader-closed'))
  reader.stdout.on('data',chunk=>{
   if(done)return
   hold=hold.length?Buffer.concat([hold,chunk]):chunk
   while(!done&&hold.length>=N){frame(hold.subarray(0,N));hold=hold.subarray(N)}
  })
  lastCheck=now()
  timer=setInterval(()=>{
   const t=now()
   if(started&&t-started>=seconds*1000)return finish('limit')
   if(!started&&t-start>60000)return finish('no-phase')
   if(fs.existsSync(file('stop-'+session)))return finish('manual')
   if(!bridge.writable())return finish('guard')
   if(t-(current?.ms??start)>5000)return finish('silence')
   if(current)control.watch(current)
   if(!checking&&t-lastCheck>530){
    lastCheck=t;checking=true
    bridge.verify().catch(e=>finish(e.message)).finally(()=>checking=false)
   }
  },22)
 }
}catch(e){connecting=false;await finish(e.message)}

