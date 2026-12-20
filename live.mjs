import {Capture} from './src/capture.mjs'
import {signature} from './src/runner.mjs'
import {publish} from './src/dashboard.mjs'
import {PlanningLoop} from './src/planning-loop.mjs'
import fs from 'node:fs'
import {Offline} from './adapter/offline.mjs'
import {Monitor} from './engine/core/dls-lab/src/state.mjs'
import {snapshot,Timeline} from './engine/index.mjs'
import {event} from './engine/frames.mjs'
import {ArchitecturalActuator} from './src/actuator-architectural.mjs'
import {N} from './src/replay.mjs'
import {LIMITS} from './adapter/continuous.mjs'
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
const bridge=new Offline(),monitor=new Monitor(),timeline=new Timeline()
let reader,hold=Buffer.alloc(0),current,started=0,done=false,lastCheck,lastView=0,verified=false,frames=0
const start=performance.now(),now=()=>performance.now()
const stats={session,mode,planner,auto,seconds,active:0,ready:0,frames:0,proposals:0,expired:0,strategyStale:0,strategyResults:0,goals:0,guided:0,accepted:0,skips:0,matched:0,timeout:0,commit:0,shots:0,opponentShots:0,unattributedShots:0,stages:{},events:{}}
const recent=[]
let supportSince
function log(type,info={}){
 if(type==='preflight'&&info.blocked)stats.failedPreflight=(stats.failedPreflight??0)+1
 if(type==='strategy-result'){
  stats.strategyResults++
  if(info.accepted)stats.goals++
  if(info.why==='expired')stats.strategyStale++
 }
 if(type==='support')supportSince=info.on?info.tick:undefined
 if(type==='rt-closed')supportSince=undefined
 const r={...info,ms:Math.round(now()-start),type}
 if(!logFile.writableEnded)logFile.write(JSON.stringify(r)+'\n')
 if(['commit','rt-matched','rt-timeout','contact','rt-closed','reject','support','support-accepted','withdraw-pressure','commit-end'].includes(type)){
  recent.unshift([r.tick,type,r.kind??r.lane??r.reason??r.code??r.why??r.on]);recent.length=Math.min(recent.length,9)
 }
 if(type==='rt-matched')stats.matched++
 if((type==='commit-end'&&info.why!=='power')||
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
 loop.feedback(input)
}
const loop=new PlanningLoop({planner,log,decision,dashboard,fatal:finish,now})
function decision(r,gate){
 const plan=r.plan
 stats.proposals++
 if(gate.age>LIMITS.age)stats.expired++
 if(gate.accepted){stats.accepted++;if(plan.guided)stats.guided++}
 stats.stages[plan.stage]=(stats.stages[plan.stage]??0)+1
 const best=plan.best
 log('decision',{
  index:plan.index,signature:signature(plan),intent:plan.intent,options:r.slate,excluded:r.audit,
  tick:plan.tick,stage:plan.stage,compute:plan.ms,age:gate.age,accepted:gate.accepted,
  blocked:gate.why,job:r.job,source:plan.source,generation:plan.generation,goal:plan.goal,tactic:plan.tactic,declined:plan.declined,n:best?.n,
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
}
function dashboard(view,gate){
  const payload={...view,live:{session,gate,planner,at:Date.now(),status:control.io.active?'play':'watch',stats,recent,execution:control.feedback(),diag:current?.diag}}
  if(!publish(file,payload)){
   stats.skippedViews=(stats.skippedViews??0)+1
   if(stats.skippedViews%60===1)log('dashboard-busy',{skipped:stats.skippedViews})
  }
}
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
  control.stop('phase');loop.invalidate('phase',true);timeline.reset();return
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
  if(c===2){
   const shooter=f.players[f.who]
   if(!shooter?.active)stats.unattributedShots++
   else if(shooter.team===us)stats.shots++
   else stats.opponentShots++
  }
  log('contact',{tick:f.tick,id:f.who,ours:f.players[f.who]?.team===us,code:c,ball:f.ball.slice(0,6)})
 }
 if(revision.changes.includes('contact')&&f.code!==8)loop.invalidate('contact')
 if(revision.changes.length)log('change',{tick:f.tick,events:revision.changes})
 if(!started){started=ms;console.log('START',mode,flag)}
 stats.active++
 if(s.ready)stats.ready++
 if(auto&&!control.io.active&&now()<started+seconds*1000-1&&s.ready&&!f.mag&&!f.mask&&!f.power&&!f.touch&&bridge.writable()){
  control.arm(s,started+seconds*1000);loop.invalidate('armed');log('armed',{tick:f.tick})
 }
 const plan=loop.observe(s,revision.reset)
 if(auto&&control.io.active){
  const io=control.io
  if(io.held.has(0)&&io.steered){
   stats.stickSamples=(stats.stickSamples??0)+1
   if(!f.mag)log('zero-held',{tick:f.tick,id:f.selected,age:ms-io.centerTime})
  }
  const before=io.seq
  control.tick(s,plan)
  if(plan)log('control-plan',{tick:f.tick,basis:plan.tick,index:plan.index,
   source:plan.source,goalTick:plan.goal?.tick,submitted:io.seq!==before,seq:io.seq,fresh:!!control.core.last?.fresh,quality:control.core.last?.estimate.quality})
 }
 if(!s.usable)return
 const show=ms-lastView>=90
 if(show)lastView=ms
 if(loop.submit(Buffer.copyBytesFrom(b),index,show,supportSince))stats.skips++
}
let timer,checking=false,connecting=true,abort
async function finish(why){
 if(done)return
 if(connecting){abort=why;return}
 done=true;clearInterval(timer);control.stop(why);reader?.kill();await loop.close()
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
