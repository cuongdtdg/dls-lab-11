import {Q,step,frameRisk,contact} from '../engine/index.mjs'
import {slotHeight} from '../engine/core/scratch/DLS27-contact-167/prior.mjs'
import catalog from '../engine/core/scratch/DLS27-contact-167/prior-db.json' with {type:'json'}
import {D2,gate,point} from '../engine/core/scratch/DLS27-static-167/model.mjs'
import {fork,refresh,react,race,meet,pos,units,advancePlayers,limit,ownerOf,
 REVIEW,GROUND_Z,LAST_TICK,CONTROL_SPEED} from './forward-state-14.mjs'
import {consume,inputTick,opening,kick,controlWitness,keyOf,activeKeys,releaseSet,armTick,BUFFER_TICKS,MAX_POWER} from './forward-kick-14.mjs'
import {command as aim} from '../engine/core/scratch/DLS27-contact-167/model.mjs'

const T=Math.trunc
const gap=(p,b)=>D2(p.x-b[0],p.y-b[1])
const same=(s,id)=>s.players[id].team===s.team
const nearby=(p,b)=>gap(p,b)<=16384
const waiting=s=>s.owner!=null&&same(s,s.owner)&&s.owner!==s.selected

function finish(s,label,info={},stop=false){
 s.terminal=stop
 s.event=label
 s.controlReady=!stop&&!waiting(s)&&!s.contested.length
 s.blocked=stop?label:waiting(s)?'selection-pending':s.contested.length?'contested':null
 const response={label,tick:s.tick,owner:s.owner,selected:s.selected,
  possession:s.possession,ball:s.ball.slice(),terminal:stop,controlReady:s.controlReady,...info}
 return {response,state:refresh(s)}
}
function disputed(s,ids,reason){
 ownerOf(s,null)
 s.flight=null;s.contested=ids;s.possession='contested'
 s.contactEvent={tick:s.tick,group:'unresolved',ids,reason,ball:s.ball.slice()}
 return finish(s,'contested',{ids,reason},true)
}
function acquired(s,p,info){
 if(s.flight?.offside.includes(p.id)){
  ownerOf(s,null)
  return [finish(s,'offside',{offender:p.id},true)]
 }
 const before=s.ball.slice()
 const incomingVelocity=before.slice(3,6)
 ownerOf(s,p.id)
 p.lock=null
 // Controlled-ball closure. Preserve the actual contact position and record
 // the incoming velocity separately. No teleport to the requested target.
 // CONTROL does not make the ball instantly follow the player's new
 // joystick direction. The first touch inherits the incoming flight. A
 // later touch or a queued KICK is what changes its velocity. This keeps the
 // ball on its measured physical trajectory between touches.
 s.ball=preserveIncomingBall(before)
 s.touch={tick:s.tick,actor:p.id,incoming:incomingVelocity.slice(),
   target:info.controlTarget?.slice()??null,mode:info.controlMode??'first-touch',age:0}
 s.contactEvent={tick:s.tick,group:'CONTROL',actor:p.id,incoming:before,
   incomingVelocity:incomingVelocity.slice(),...info}
 const label=same(s,p.id)?'receiver-contact':'opponent-interception'
 if(!waiting(s)){
  react(s)
  return [finish(s,label,info)]
 }
 const pending=fork(s)
 pending.handoff={from:s.selected,to:p.id,status:'unconfirmed',tick:s.tick}
 s.handoff={...pending.handoff,status:'hypothetical'}
 s.selected=p.id
 react(s)
 react(pending)
 return [finish(s,label,info),finish(pending,'receiver-handoff-pending',info)]
}

function endOfPlay(s,prev){
 const b=s.ball,hits=frameRisk(prev,b)
 if(hits.length){
  ownerOf(s,null)
  return finish(s,'frame-risk',{hits},true)
 }
 const x=Math.abs(b[0])>=38*Q,y=Math.abs(b[1])>=57*Q
 if(!x&&!y)return null
 ownerOf(s,null)
 const crossing=y?point(prev,b):null
 if(gate(crossing)){
  s.goal=Math.sign(crossing[1])*s.sign
  return finish(s,s.goal>0?'goal-corridor':'own-goal-corridor',{crossing},true)
 }
 return finish(s,'out',{crossing},true)
}

function flightStart(s,p,release){
 const sign=s.signs[p.team],rivals=s.players.filter(q=>q.active&&q.team!==p.team)
 const line=rivals.map(q=>sign*q.y).sort((a,b)=>b-a)[1]??57*Q
 const offside=s.players.filter(q=>q.active&&q.team===p.team&&q.id!==p.id&&
  sign*q.y>Math.max(0,line,sign*release.ball[1])).map(q=>q.id)
 s.contactEvent={tick:s.tick,actor:p.id,group:'KICK',incoming:s.ball.slice(),release}
 p.lock=null
 ownerOf(s,null)
 s.ball=release.ball.slice()
 s.lastKick=s.contactEvent
 s.flight={start:s.tick,source:p.id,offside,code:release.code,separated:false,
  keeper:rivals.find(q=>q.slot===0)?.id,saveConsidered:false}
 const ranks=race(s)
 s.flight.ranks=ranks;s.flight.rankedAt=s.tick
 react(s,ranks)
}

const savesById=new Map(catalog.save.map(c=>[c.id,c]))
// Pure contact-boundary helpers are kept public for offline regression tests.
// CONTROL preserves the incoming flight, while the next touch is what may
// redirect the ball.
export function preserveIncomingBall(ball){
 const v=ball.slice(3,6)
 return [...ball.slice(0,3),...v,0,T(v[1]/8),-T(v[0]/8),0,T(Math.hypot(...v))]
}
export function integrateOwnedBall(ball,ground){return step(ball,ground)}
// Same clip filters as prior.keeper, evaluated at the displaced keeper
// and actual ball of this tick, never at a guessed action endpoint.
function keeperOpportunity(s){
 if(!s.flight||s.flight.saveConsidered)return null
 const g=s.players[s.flight.keeper],b=s.ball,j=s.tick-s.flight.start
 if(!g||j>130||g.lock||b[2]>=4*Q)return null
 // A pose completion delay excludes opening a NEW dive. It is not a
 // refractory period for the dive already visible before the release.
 // No onset tick is known, so this remains a possible contact only.
 const active=g.delay>0&&g.mode===14?savesById.get(g.anim):null
 if(g.delay&&!active)return null
 const d=Math.hypot(b[0]-g.x,b[1]-g.y)
 if(d>=4*Q)return null
 const size=g.u.readUInt16LE(120)
 let best=null
 for(const clip of active?[active]:catalog.save){
  if((!active&&j<clip.k-4)||b[9]>clip.limit)continue
  for(let i=0;i<clip.points.length;i++){
   const dz=b[2]-slotHeight(clip,i,size)
   if(dz< -4096||dz>16384)continue
   const [x,y]=clip.points[i]
   const miss=Math.max(0,d-T(Math.hypot(x,y)*381/128*size/128))
   if(miss<=Q/2&&(!best||miss<best.miss))best={id:clip.id,i,dz,miss,j,idKeeper:g.id,
    basis:active?'observed-dive':'prospective-dive'}
  }
 }
 if(!best)return null
 s.flight={...s.flight,saveConsidered:true}
 const block=fork(s)
 block.contactEvent={group:'GKSAVE',tick:s.tick,actor:g.id,save:best,ball:b.slice()}
 return finish(block,'keeper-intervention',{save:best},true)
}

function revisit(s){
 const ranks=race(s)
 s.flight={...s.flight,ranks,rankedAt:s.tick}
 react(s,ranks)
 return ranks
}

// A reach estimate cannot award possession. Check the realized route at each
// flight tick, including fast blocks and competing scheduled contacts.
function physical(s,skip,action=null){
 const hits=[]
 for(const p of s.players){
  if(!p.active||p.id===skip||p.id===s.owner||p.lock?.due>s.tick)continue
  if(p.id===s.flight?.source&&!s.flight.separated)continue
  if(s.owner!=null&&p.team===s.players[s.owner].team)continue
  if(p.delay||p.special||p.mode===9||!nearby(p,s.ball)||s.ball[2]>limit(s,p))continue
  hits.push(p)
 }
 if(!hits.length)return null
 if(s.owner!=null||hits.length>1)
  return [disputed(s,[...(s.owner==null?[]:[s.owner]),...hits.map(p=>p.id)],'overlap')]
 const p=hits[0]
 if(s.ball[9]>CONTROL_SPEED)return [disputed(s,[p.id],'fast-block')]
 const witness=controlWitness(p,s.ball[2])
 if(!witness)return null
 const planned=action?.controlIntent?{
  controlTarget:action.target,
  controlMode:action.controlIntent
 }:{}
 return acquired(s,p,{witness,...planned})
}

function scheduled(s){
 const due=[]
 for(const p of s.players){
  if(!p.active||!p.lock||p.lock.due>s.tick)continue
  const l=p.lock;p.lock=null
  const z=contact(p,s.ball[2])
  if(z.gate===false||!nearby(p,s.ball)&&D2(l.point[0]-s.ball[0],l.point[1]-s.ball[1])>16384){
   // A missed locked touch must not reattach the ball on the next tick.
   if(p.id===s.owner&&['CONTROL','KICK'].includes(l.group))ownerOf(s,null)
   continue
  }
  due.push({p,l})
 }
 return due
}

function heldBall(s,previous,b){
 // Ownership does not mean that the ball is glued to the player's root.
 // Between two contacts DLS keeps integrating the ball's own velocity. The
 // next touch or a queued KICK is the only event allowed to redirect it.
 const next=integrateOwnedBall(b,s.ground)
 if(s.touch)s.touch.age=(s.touch.age??0)+1
 return next
}

function advance(s,override,freeBall){
 const b=s.ball,p=s.players[s.owner],old=p&&[p.x,p.y]
 advancePlayers(s,override)
 s.ball=!p||freeBall?step(b,s.ground):heldBall(s,old,b)
 s.corridor.push({at:pos(s.ball),time:s.corridor.length+1,tick:s.tick,height:s.ball[2]/Q,
  phase:!p?'flight':freeBall?'opening':'carry',source:!p?s.flight?.source:null})
 if(s.flight&&!s.flight.separated&&!nearby(s.players[s.flight.source],s.ball))
  s.flight={...s.flight,separated:true}
 return endOfPlay(s,b)
}

function flight(s,allowOffer){
 const alternatives=[]
 for(let i=1;i<=s.lookahead;i++){
  inputTick(s,null,i)
  const end=advance(s,null,true)
  if(end)return [...alternatives,end]
  const due=scheduled(s)
  if(due.length)return [...alternatives,...resolveDue(s,due)]
  const save=keeperOpportunity(s)
  if(save)alternatives.push(save)
  const event=physical(s,null)
  if(event)return [...alternatives,...event]
  // Reassign on missed ETA as well as the +15 research checkpoint.
  const missed=s.players.some(p=>p.active&&p.role==='intercept'&&p.eta===0)
  if(s.flight&&(i===REVIEW||missed)){
   const ranks=revisit(s),first=ranks.find(r=>!s.flight.offside.includes(r.id))
   if(i===REVIEW&&allowOffer&&first&&first.id!==s.selected&&same(s,first.id)&&first.k>s.inputDelay){
    const offer=fork(s)
    offer.handoff={from:s.selected,to:first.id,status:'hypothetical',tick:s.tick}
    offer.selected=first.id
    react(offer,ranks)
    alternatives.push(finish(offer,'incoming-selection',{eta:first.k}))
   }
   // A pass reaches the same decision boundary for either team. Do not
   // mix a decision here with a forced continuation to reception.
   if(i===REVIEW&&allowOffer)return [...alternatives,finish(s,'pass-flight')]
  }
 }
 return [...alternatives,finish(s,'flight-horizon',{},!allowOffer)]
}

function released(s,p,release){
 return releaseSet(s,p,release).flatMap(r=>{
  const branch=fork(s)
  flightStart(branch,branch.players[p.id],r)
  return flight(branch,r.code!==2)
 })
}

function resolveDue(s,due){
 const {p,l}=due[0]
 if(due.length>1)return [disputed(s,due.map(x=>x.p.id),'simultaneous-schedules')]
 if(s.flight?.offside.includes(p.id))return [finish(s,'offside',{offender:p.id},true)]
 const rival=s.players.find(q=>q.active&&q.team!==p.team&&nearby(q,s.ball)&&limit(s,q)>=s.ball[2])
 if(rival)return [disputed(s,[p.id,rival.id],'scheduled-overlap')]
 if(l.group==='KICK'&&l.release){
  if(D2(l.release.ball[0]-s.ball[0],l.release.ball[1]-s.ball[1])>16384)
   return [finish(s,'lock-origin-mismatch',{id:p.id,expected:l.release.ball.slice(0,3)},true)]
  if(p.id===s.selected)for(const key of activeKeys(s))consume(s,key)
  return released(s,p,{...l.release,source:'observed-lock'})
 }
 if(l.group==='CONTROL')return acquired(s,p,{clip:l.clip,source:'observed-lock'})
 return [disputed(s,[p.id],l.group)]
}

// Joint evolution up to a visible event. AI intentions are hypotheses
// expressed in equivalent mechanical commands. No human packet is forged
// for the other team and no opponent intent is chosen by the maximizer.
function defend(s,a,response){
 const carrier=s.players[s.owner],defender=s.players[s.selected]
 const attempt=response.intent
 const q=attempt?.key?{aim:aim(attempt.deg),power:attempt.n,key:attempt.key,left:BUFFER_TICKS}:null
 const ready=Math.max(1,carrier.delay,carrier.latency)
 const target=units(a.target)
 const override=[...target,meet(defender,target,a.arrive??a.duration,true)]
 if(!a.support)s.support=null
 else if(!s.support&&response.helper!=null){
  s.support={slot:s.players[response.helper].slot,since:s.tick+a.supportDelay,source:'hypothesis'}
 }
 s.drive=attempt?.target?units(attempt.target):carrier.goal.slice()
 react(s)
 let pending=null
 const until=Math.max(a.duration,q?ready:0)
 for(let i=1;i<=until||pending;i++){
  // Apply the original plan, including its reaction delay. On the world
  // clock both teams move before either side is given a contact.
  if(i>1&&(s.support?.since===s.tick||i===REVIEW+1))react(s)
  inputTick(s,a,i)
  const end=advance(s,override,!!pending||!!carrier.lock)
  if(end)return [end]
  const due=scheduled(s)
  if(due.length){
   if(pending?.due===s.tick)return [disputed(s,[carrier.id,...due.map(d=>d.p.id)],'simultaneous-kick')]
   return resolveDue(s,due)
  }
  const hit=physical(s,null)
  if(hit)return hit
  if(s.owner==null)return [finish(s,'missed-lock')]
  if(q&&i===ready&&!carrier.lock){
   pending=opening(s,carrier,q,override)
   if(pending)s.formation={opening:pending.start,due:pending.due,key:q.key,power:q.power,ai:true}
   else return [finish(s,'opponent-clip-unknown',{attempt},true)]
  }
  if(pending&&s.tick>=pending.due){
   const r=kick(s,carrier,pending,q)
   if(!r){
    if(!nearby(carrier,s.ball))ownerOf(s,null)
    return [finish(s,'opponent-clip-unknown',{attempt},true)]
   }
   return released(s,carrier,r)
  }
 }
 return [finish(s,'opponent-carry')]
}

function run(s,a,alternatives){
 const p=s.players[s.selected],incoming=s.owner==null
 const control=a.family==='intercept'
 if(incoming){
  const ranks=race(s)
  react(s,ranks)
  const r=ranks.find(r=>r.id===p.id)
  if(r)p.eta=r.k
 }else react(s)
 let pending=null,packet=null,clear=null
 const release=a.key?armTick(s,a):0
 const arrival=a.arrive??p.eta
 const until=a.key?release+BUFFER_TICKS:control?Math.min(s.lookahead,Math.max(REVIEW,arrival||0)):a.duration
 const target=a.target&&units(a.target)
 const command=a.key||a.family==='wait'?null:[...target,control&&arrival>0&&arrival<=s.lookahead?
  meet(p,target,arrival,true):a.run??8192]
 const dir=a.deg*Math.PI/180
 for(let i=1;i<=until;i++){
  if(i===REVIEW+1&&s.owner!=null&&!pending&&!p.lock)react(s)
  const q=inputTick(s,a,i)
  if(q?.cleared)clear=q
  if(q?.power)packet=q
  const locked=s.players[s.owner]?.lock
  const free=!!(locked&&['CONTROL','KICK'].includes(locked.group)||pending&&pending.start<s.tick+1)
  const charging=a.key&&!incoming&&!pending&&!locked
  const steer=charging?[p.x-T(Q*Math.sin(dir)),p.y+T(Q*Math.cos(dir)),Math.max(p.run,0)]:
   incoming&&a.key&&p.role==='intercept'?p.plan:command
  const end=advance(s,steer,free)
  if(end)return [end]
  const due=scheduled(s)
  if(due.length){
   if(pending?.due===s.tick)return [disputed(s,[p.id,...due.map(x=>x.p.id)],'simultaneous-kick')]
   return resolveDue(s,due)
  }
  const save=keeperOpportunity(s)
  if(save)alternatives.push(save)
  if(clear)return physical(s,null)??[finish(s,'queue-cleared',{clear})]
  const replace=p.has&&p.lock?.group==='CONTROL'&&p.lock.kind===2
  if(a.key&&q?.power&&!pending&&(!p.lock||replace)&&(p.has||p.task===4)){
   pending=opening(s,p,q)
   if(pending){
    if(replace)p.lock=null
    s.formation={armed:s.tick,opening:pending.start,due:pending.due,key:q.key,power:q.power,replace:!!replace}
   }
  }
  if(pending&&pending.due===s.tick){
   const release=q?.power&&(!incoming||nearby(p,s.ball))?kick(s,p,pending,packet):null
   if(release){
    if(s.flight?.offside.includes(p.id))return [finish(s,'offside',{offender:p.id},true)]
    const opponents=s.players.filter(r=>r.active&&r.team!==p.team&&nearby(r,s.ball)&&limit(s,r)>=s.ball[2])
    if(opponents.length)return [disputed(s,[p.id,...opponents.map(o=>o.id)],'kick-interruption')]
    const branches=[]
    if(incoming&&s.ball[9]<=CONTROL_SPEED){
     const witness=controlWitness(p,s.ball[2])
     if(witness){
      const trap=fork(s)
      branches.push(...acquired(trap,trap.players[p.id],{witness,insteadOf:'KICK'}))
     }
    }
    consume(s,a.key)
    return [...branches,...released(s,p,release)]
   }
   if(!nearby(p,s.ball))ownerOf(s,null)
   return [finish(s,'unresolved-kick',{pending},true)]
  }
  const event=physical(s,pending&&pending.start<=s.tick?p.id:null,a)
  if(event)return event
  const missed=s.players.some(q=>q.role==='intercept'&&q.eta===0)
  if(control&&s.flight&&(s.tick-s.flight.rankedAt>=REVIEW||missed))revisit(s)
  if(control&&i>=REVIEW&&(i>=arrival||missed))
   return [finish(s,'reassess-flight')]
  if(a.key&&i>=release&&!q?.power)return [finish(s,'queue-expired')]
  if(a.key&&packet&&!pending&&p.has&&!p.lock)return [finish(s,'no-compatible-clip',{},true)]
 }
 return [finish(s,control?'intercept-horizon':a.family+'-end',{},!!a.key)]
}

export function simulateResponse(state,action,response,meter=null){
 if(state.terminal||!state.controlReady||action?.actor!==state.selected)return []
 if(!['carry','intercept','press','cover','wait','queued',...Object.keys(keyOf)].includes(action.family))return []
 if(action.key!==keyOf[action.family]&&action.family!=='queued')return []
 if(action.family!=='wait'&&!Number.isFinite(action.deg))return []
 if(action.run!=null&&(!Number.isInteger(action.run)||action.run<0||action.run>16384))return []
 if(action.key&&(!['A','B','C'].includes(action.key)||!Number.isFinite(action.deg)||
    !Number.isInteger(action.n)||action.n<1||action.n>MAX_POWER))return []
 if(action.family==='queued'){
  if(!activeKeys(state).includes(action.key))return []
  const q=state.queues[action.key]
  if(!q.power||q.aim!==aim(action.deg)||action.prefix!==q.power||
     action.buffered!==!!q.left||action.charging!==!q.left||
     (q.left?action.n!==q.power:action.n<q.power))return []
 }else if(action.buffered||action.charging||action.prefix!=null)return []
 if(action.arrive!=null&&(!Number.isInteger(action.arrive)||action.arrive<1||action.arrive>LAST_TICK))return []
 if(action.support&&(action.family!=='cover'||!Number.isInteger(action.supportDelay)||
    action.supportDelay<0||action.supportDelay>LAST_TICK))return []
 if(action.family!=='wait'&&action.family!=='queued'&&activeKeys(state).length&&
    state.possession!=='opponent')return []
 const lock=state.players[state.selected].lock
 if(lock&&action.family!=='wait'&&!(lock.group==='CONTROL'&&lock.kind===2&&state.owner===state.selected))return []
 if(action.key&&state.owner!=null&&state.owner!==state.selected)return []
 if(!action.key&&action.family!=='intercept'&&(!Number.isInteger(action.duration)||action.duration<1||
    action.duration>LAST_TICK))return []
 if(!action.key&&action.family!=='wait'&&(!Array.isArray(action.target)||action.target.length!==2||
    !action.target.every(Number.isFinite)))return []
 if(action.family==='carry'&&state.owner!==state.selected||
    action.family==='intercept'&&state.owner!=null||
    ['press','cover'].includes(action.family)&&state.possession!=='opponent')return []
 const start=state.tick,s=fork(state)
 if(meter){s.meter=meter;meter.calls++}
 s.shape=response.shape??state.shape
 s.formation=null;s.corridor=[]
 const branches=[]
 const outcomes=s.possession==='opponent'&&['press','cover'].includes(action.family)?
  defend(s,action,response):run(s,action,branches)
 branches.push(...outcomes)
 return branches.map(({response:event,state:next})=>{
  delete next.meter
  const duration=next.tick-start
  const history=[...state.history,{action,response:event.label,duration,tick:next.tick,
   formation:next.formation,release:next.lastKick?.tick>start?next.lastKick:null}]
  return {scenario:response.id,response:{...event,duration},state:{...next,history}}
 })
}
