import {Continuous,LIMITS} from '../adapter/continuous.mjs'
import {ControlCore,bits,predictEdge,ReleaseTiming} from './control-core.mjs'
import {recheck} from './recheck.mjs'
export {controlIdentity} from './control-core.mjs'

const aligned=(input,deg)=>input.mag>0&&input.angle>=0&&
  Math.abs(((input.angle*360/16384-deg+540)%360+360)%360-180)<=4

// Only DOWN actually sent creates a charge. A requested kick can still
// be replaced during aiming. UP may enqueue it, so never retry it on faith.
export class ArchitecturalActuator {
  constructor(bridge,log,now=()=>performance.now()){
    this.log=log;this.now=now;this.core=new ControlCore()
    this.timing=new ReleaseTiming()
    this.io=new Continuous(bridge,(type,data)=>{
      if(type==='rt-matched')this.timing.observe(data)
      if(type==='rt-closed'&&this.charge){
        const a=this.charge
        this.charge=null
        log('commit-end',{tick:data.tick,id:a.id,basis:a.tick,index:a.index,source:a.source,goalTick:a.goalTick,key:a.key,kind:a.kind,elapsed:data.tick-a.start,why:data.reason})
      }
      log(type,data)
    },now)
  }
  arm(s,deadline){
    this.key=this.io.arm(s,s.frame.count===12?'training':'offline22',deadline).key
    this.core.reset();this.seq=0;this.stage=null;this.charge=null;this.supportSeen=false
    this.fallback=null;this.lastSent=-Infinity;this.forecast=null
    this.log('architecture-arm',{tick:s.frame.tick})
  }
  stop(reason='manual'){
    if(this.io.active)this.io.stop(reason)
    this.core.reset();this.charge=this.forecast=null
  }
  clearActions(why){
    const io=this.io
    if(!io.active)return
    if(this.charge){
      const a=this.charge
      this.log('commit-end',{tick:io.last.frame.tick,id:a.id,basis:a.tick,index:a.index,source:a.source,goalTick:a.goalTick,key:a.key,kind:a.kind,elapsed:io.last.frame.tick-a.start,why})
      this.charge=null
    }
    if(io.pad||io.held.size>Number(io.held.has(0))||io.blocked||io.target?.mask){
      io.clearActions(why)
      this.log('action-release',{why,tick:io.last.frame.tick})
    }
  }
  feedback(){
    const d=this.core.last,io=this.io,c=d?.estimate.control
    const stage=!io.active?'off':c?.locked?'kick':c?.buffered?'buffered':
      this.charge?'charging':io.pad?'support':io.held.has(2)?'press':
      [...io.pending.keys()].some(k=>k!==0)?'release':d?.action?'aiming':'idle'
    return {stage,tick:d?.estimate.tick,quality:d?.estimate.quality,goal:d?.goal,
      requested:d?.steering,actual:d?.estimate.input,group:c?.group,due:c?.due,
      charge:this.charge,forecast:this.forecast,held:[...io.held],support:io.pad,
      awaiting:[...io.pending.keys()]}
  }
  watch(s){
    if(!this.io.active)return
    const now=this.now()
    if(!this.io.guard(s,'architectural'))return
    const last=this.core.last?.steering
    if(this.io.held.has(0)&&(!last||now-last.at>LIMITS.hard))return this.stop('intent-expired')
    if(this.charge&&now-this.io.started>=LIMITS.charge||now-s.ms>LIMITS.silence){
      try{this.clearActions('watch')}catch{this.stop('channel')}
    }
  }
  tick(s,plan){
    if(!this.io.active)return
    try{
      this.advance(s,plan)
      const feedback=this.feedback()
      if(feedback.stage!==this.stage){this.stage=feedback.stage;this.log('execution',feedback)}
    }catch(err){
      this.log('architecture-fault',{tick:s?.frame?.tick,why:err.message})
      this.stop('fault')
    }
  }
  advance(s,plan){
    const io=this.io,now=this.now(),d=this.core.update(s,plan,now),e=d.estimate
    if(d.transition.hard)return this.stop('architecture-'+e.quality)
    if(!io.guard(s,'architectural'))return
    io.last=s
    // A sample can confirm a previous command before movement is ready.
    io.observe(s,'architectural')
    if(!io.active)return
    const f=s.frame,c=e.control
    if(this.forecast&&e.tick>=this.forecast.tick){
      const pred=this.forecast,obs=c.queues[pred.key]
      this.log('queue-check',{tick:e.tick,pred,obs,adjacent:e.tick===pred.tick&&s.usable})
      this.forecast=null
    }
    if(io.pad&&c.support&&!this.supportSeen){
      this.supportSeen=true
      this.log('support-accepted',{tick:e.tick,slot:f.head.readInt8(25852)})
    }
    const opponent=f.att?null:f.owners[0]
    if(this.fallback!==opponent)this.fallback=null
    const press=io.pending.get(2)
    if(!f.att&&press?.edge==='down'&&!press.power&&now-press.at>=LIMITS.silence&&
       !((f.mask|f.touch)&2)&&!c.pressure){
      this.fallback=opponent
      this.log('withdraw-pressure',{tick:e.tick,opponent,delay:now-press.at})
      io.send(2,'up',null,'no-pressure-echo')
    }
    if(!d.steering&&io.held.has(0))return this.stop('intent-expired')
    if(e.quality==='repeat'&&!c.handoff)return
    const a=this.charge
    if(a){
      const key=a.key,queue=c.queues[key],release=this.timing.project(e,a)
      const charged=Math.max(f.power,queue.power)>=a.n||
        (s.ready&&queue.held&&queue.power>0&&release.power>=a.n)
      const interrupted=!f.att||a.id!==f.selected||f.owners.length>1||c.locked||c.buffered||
        f.owners.some(id=>id!==a.id)||!io.held.has(bits[key]===4?3:bits[key])
      const unreliable=!s.usable||s.dt!==1||e.quality==='resync'||now-s.ms>LIMITS.age
      if(charged||interrupted||unreliable||now-io.started>=LIMITS.charge){
        this.log('release-estimate',{tick:e.tick,key,n:a.n,read:queue.power,release,charged})
        this.forecast=predictEdge(e,a,'up')
        this.clearActions(charged?'power':c.locked?'kick':c.buffered?'queue':interrupted?'handoff':'sample')
        return
      }
      // A charge already being applied owns its original aim, even when
      // the planner has switched to pending or a different candidate.
      this.forecast=predictEdge(e,a,'hold')
      return
    }
    if(d.transition.releaseAction)this.clearActions(e.quality)
    if(!d.fresh){
      if(!d.steering||now-d.steering.at>LIMITS.age)this.clearActions('plan-expired')
      return
    }
    const steering=d.steering,z=d.action
    if(!steering||!s.ready||!s.usable||this.now()-s.ms>LIMITS.age)return
    const neutral=!f.mask&&!f.touch&&!f.power
    const available=neutral&&!io.pad&&![1,2,3].some(k=>io.pending.has(k)||io.held.has(k))&&
      io.held.has(0)&&io.steered&&!io.pending.has(0)&&!c.support&&e.tick-io.padUp>=2
    const wantPad=z?.mode==='support'&&!f.att&&neutral
    if(!wantPad)io.support(false)
    let charge=z?.mode==='charge'&&available&&aligned(e.input,z.deg)&&
      io.until-now>(z.n+this.timing.ticks())*1000/60&&
      (z.latest==null||e.tick<=z.latest)&&z.tick>this.lastSent&&!Object.values(c.queues).some(q=>q.held||q.left)&&
      (f.owners[0]===f.selected||(!f.owners.length&&f.players[f.selected].task===4))
    const best=plan?.best
    if(charge&&best&&(plan?.source||best.shot||best.receiver!=null)){
      const check=recheck(f,plan.best,e.input.angle*360/16384)
      const age=this.now()-s.ms
      const planAge=this.now()-plan.at
      const blocked=check.why??(plan.guided&&this.now()>=plan.goal.deadline?'goal-ended':age>LIMITS.age?'sample-expired':planAge>LIMITS.age?'plan-expired':
        this.now()>=io.until?'session-ended':null)
      this.log('preflight',{...check,basis:z.tick,tick:e.tick,key:z.key,age,planAge,blocked,
        source:plan.source,index:plan.index,goalTick:plan.goal?.tick})
      if(blocked)charge=false
    }
    const dispatch=this.now()
    if(charge&&!best){
      this.log('execution-rejected',{tick:e.tick,basis:z?.tick,index:plan?.index,why:'missing-action'})
      charge=false
    }
    if(dispatch>=io.until||dispatch-s.ms>LIMITS.age||dispatch-plan.at>LIMITS.age||
       (plan.guided&&dispatch>=plan.goal.deadline)){
      this.log('execution-rejected',{tick:e.tick,basis:z?.tick,index:plan.index,why:'deadline'})
      return
    }
    if(charge&&io.until-dispatch<=(z.n+this.timing.ticks())*1000/60){
      this.log('execution-rejected',{tick:e.tick,basis:z.tick,index:plan.index,why:'release-deadline'})
      charge=false
    }
    const pressure=z?.mode==='press'&&this.fallback==null&&!io.pad&&!c.support&&
      e.tick-io.padUp>=2&&f.mag>0&&(available||io.held.has(2))
    const mask=charge?bits[z.key]:pressure?2:0
    io.accept({key:this.key,seq:++this.seq,epoch:e.epoch,tick:steering.tick,
      angle:steering.angle,amount:steering.amount,mask,power:charge?z.n:0,
      expect:{selected:f.selected,att:f.att}},s,'architectural')
    io.update(s,'architectural')
    if(!io.active)return
    if(charge&&io.held.has(mask===4?3:mask)){
      this.charge={...z,start:e.tick,index:plan.index,source:plan.source,goalTick:plan.goal?.tick}
      this.forecast=predictEdge(e,z,'down')
      this.lastSent=e.tick
      this.log('commit',{...z,source:plan.source,index:plan.index,goalTick:plan.goal?.tick,tick:e.tick,basis:z.tick,due:c.due,forecast:this.forecast})
    }
    if(wantPad&&!io.pad&&io.steered){
      this.supportSeen=false
      io.support(true)
    }
  }
}
