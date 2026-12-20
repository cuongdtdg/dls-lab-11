import {readQueues,Q,transition} from '../engine/index.mjs'
import {speed,alpha} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import {tables} from '../engine/core/scratch/DLS27-field-167/read.mjs'
import {groups} from '../engine/core/scratch/DLS27-contact-167/load.mjs'
import {command} from '../engine/core/scratch/DLS27-contact-167/model.mjs'
import {LIMITS} from '../adapter/continuous.mjs'

const freeze=Object.freeze
export const bits=freeze({A:1,B:2,C:4})
export function controlIdentity(f){
  const p=f.players[f.selected]
  return [f.phase,f.selected,+f.att,f.owners.join(','),p?.task,p?.c(0x960),+!!p?.c(0x961)].join('/')
}

// Monitor has already removed the offset between device and host clocks.
// Never compare performance.now() to the raw device boot time.
export class StateEstimator {
  constructor(){this.reset()}
  reset(){this.last=null;this.sequence=0}
  observe(s,now=s?.ms){
    const f=s?.frame,prev=this.last,diag=s?.diag
    if(!f?.ok||!f.ground||![12,22].includes(f.count)||!f.players?.[f.selected]?.active||!f.head||!diag){
      this.reset();return freeze({quality:'invalid',tick:f?.tick})
    }
    const roster=f.players.map(p=>p.attrs+Number(p.active)).join()
    const p=f.players[f.selected],dt=prev?f.tick-prev.tick:null
    const identity=controlIdentity(f),handoff=!!prev&&prev.identity!==identity
    const age=now-s.ms
    const quality=f.phase!==1?'phase':prev&&prev.roster!==roster?'roster':
      dt<0||s.dt<0||prev&&f.devUs<prev.devUs?'rollback':
      !Number.isFinite(age+diag.backlog+diag.interval)||age<0||age>LIMITS.hard||diag.interval>LIMITS.hard||diag.backlog>LIMITS.lag?'stale':
      dt===0?'repeat':dt>1||s.dt>1?'gap':prev&&diag.epoch!==prev.epoch?'resync':
      !s.ready||!s.usable||age>LIMITS.age||f.owners.length>1?'unready':handoff?'handoff':'fresh'
    this.last={roster,tick:f.tick,identity,epoch:diag.epoch,devUs:f.devUs}
    const players=freeze(f.players.map(({id,active,team,x,y,vx,vy,task,eta,energy,anim,attrs,delay,run})=>
      freeze({id,active,team,x,y,vx,vy,task,eta,energy,anim,attrs,delay,run})))
    const queues=readQueues(f)
    for(const q of Object.values(queues))freeze(q)
    const group=groups[p.anim],remaining=p.c(0x961)
    return freeze({
      sequence:++this.sequence,epoch:diag.epoch,quality,dt,phase:f.phase,tick:f.tick,
      physical:freeze({selected:f.selected,att:f.att,owners:freeze([...f.owners]),ball:freeze(f.ball.slice(0,10)),players}),
      input:freeze({angle:f.angle,mag:f.mag,mask:f.mask,touch:f.touch,power:f.power}),
      control:freeze({identity,handoff,queues:freeze(queues),group,anim:p.anim,locked:group==='KICK'&&remaining>0,
        due:remaining&&remaining<=55&&['KICK','CONTROL','GKSAVE'].includes(group)?f.tick+remaining:null,
        buffered:Object.values(queues).some(q=>q.left),support:f.head.readInt32LE(25776)===9,pressure:!!f.head[25769]}),
      timing:freeze({sampleMs:s.ms,now,interval:diag.interval,backlog:diag.backlog,ready:s.ready,usable:s.usable})
    })
  }
}

// Continuous amplitude is an estimate. Use the engine's pose end, inertia
// integral and speed cap. Explicit planner amplitudes always take priority.
export function steeringTarget(f,z){
  const p=f.players[f.selected],j=z.eta-p.delay
  if(z.amount!=null||z.boundaryBrake||!z.intercept||!z.to||!Number.isInteger(j)||j<1||j>390||p.raw[3]<40||p.raw[3]>99)
    return {angle:z.deg,amount:z.amount??1}
  const v=speed(p,8192),w=alpha(p.raw[3],j,tables(f))
  if(!v||!w)return {angle:z.deg,amount:1}
  const drift=Math.trunc((16384-w)*j/128)/128
  const [dx,dy]=z.to.map((x,i)=>x*Q-p.end[i]-drift*p.vel[i])
  const distance=Math.hypot(dx,dy),reach=Math.trunc(w*v/16384)*j
  return {angle:distance?Math.atan2(-dx,dy)*180/Math.PI:z.deg,
    amount:Math.max(.13,Math.min(1,distance/Math.max(1,reach))),distance,reach,drift}
}

// Session-local estimate from completed releases only. The lower median
// includes the physical minimum of one tick as a conservative prior.
export class ReleaseTiming {
  constructor(){this.samples=[1]}
  observe(r){
    const ticks=r.tick-r.from
    if(r.edge==='up'&&r.why==='power'&&r.power>0&&r.readPower>0&&!r.late&&
       Number.isInteger(ticks)&&ticks>=1&&ticks<=30)this.samples.push(ticks)
  }
  ticks(){
    const sorted=this.samples.toSorted((a,b)=>a-b)
    return sorted[(sorted.length-1)>>1]
  }
  project(e,z){
    let queues=e.control.queues
    const key=z.key,ticks=this.ticks(),angle=acceptedAngle(e,z)
    for(let j=1;j<ticks&&queues[key].held&&!queues[key].left;j++){
      queues=transition(queues,{[key]:{held:true}},angle).queues
    }
    const q=transition(queues,{[key]:{released:true}},angle).queues[key]
    return {ticks,power:q.power,left:q.left,aim:q.aim}
  }
}
const acceptedAngle=(e,z)=>e.input.angle>=0&&e.input.mag>0?(e.input.angle+8192)&16383:command(z.deg)
export function predictEdge(e,z,edge){
  const key=z.key,held=edge!=='up'
  const q=transition(e.control.queues,{[key]:{held,pressed:edge==='down',released:!held}},acceptedAngle(e,z)).queues[key]
  return {tick:e.tick+1,key,edge,power:q.power,left:q.left,aim:q.aim}
}

export class IntentArbiter {
  constructor(){this.clear()}
  clear(){this.steering=this.action=this.goal=null;this.barrier=-Infinity;this.latest=-Infinity}
  onQuality(e){
    const hard=['invalid','phase','roster','rollback','stale'].includes(e.quality)
    const interrupted=!['fresh','repeat'].includes(e.quality)||e.control?.handoff
    if(hard)this.clear()
    else {
      if(interrupted){
        this.action=this.goal=null
        this.barrier=e.tick
      }
      if(this.steering&&e.timing.now-this.steering.at>LIMITS.hard)this.steering=null
    }
    return {hard,holdSteering:!hard,releaseAction:!!(hard||interrupted)}
  }
  submit(e,plan,f){
    const z=plan?.best
    const fresh=!!z&&Number.isFinite(z.deg)&&Number.isFinite(plan.at)&&plan.at<=e.timing.sampleMs&&
      e.timing.now-plan.at<=LIMITS.age&&plan.epoch===e.epoch&&plan.identity===e.control.identity&&
      plan.tick>=Math.max(this.barrier,this.latest)&&plan.tick<=e.tick&&e.tick-plan.tick<=4
    let actionProposal=null
    if(fresh){
      this.latest=plan.tick
      this.goal=freeze({stage:plan.stage,tick:plan.tick,reason:z.reason??null,follow:z.follow})
      const steering=f?steeringTarget(f,z):{angle:z.deg,amount:z.amount??1}
      this.steering=freeze({...steering,tick:plan.tick,at:plan.at})
      const {att,selected}=e.physical
      const mode=att&&bits[z.key]&&Number.isInteger(z.n)&&z.n>=1&&z.n<=30?'charge':
        !att&&plan.stage==='defend'?(z.secondary?'support':z.key==='B'?'press':null):null
      const prev=this.action
      this.action=mode&&!e.control.buffered&&!e.control.locked&&e.quality==='fresh'?
        freeze({mode,id:selected,key:z.key,n:z.n??0,deg:z.deg,kind:z.kind,receiver:z.receiver,margin:z.margin,
          tick:plan.tick,at:plan.at,latest:z.latest,when:z.when,identity:e.control.identity}):null
      if(this.action&&(!prev||['mode','key','n','receiver','deg'].some(k=>prev[k]!==this.action[k])))actionProposal=this.action
    }
    return {fresh,steering:this.steering,action:this.action,actionProposal,goal:this.goal}
  }
}

export class ControlCore {
  constructor(){this.estimator=new StateEstimator();this.arbiter=new IntentArbiter();this.last=null}
  reset(){this.estimator.reset();this.arbiter.clear();this.last=null}
  update(s,plan,now=s?.ms){
    const estimate=this.estimator.observe(s,now),transition=this.arbiter.onQuality(estimate)
    const accept=['fresh','handoff'].includes(estimate.quality)
    const proposal=accept?this.arbiter.submit(estimate,plan,s.frame):null
    return this.last={estimate,transition,fresh:!!proposal?.fresh,steering:this.arbiter.steering,
      action:proposal?.fresh?proposal.action:null,goal:this.arbiter.goal}
  }
}
