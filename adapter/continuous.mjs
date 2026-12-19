import {randomUUID} from 'node:crypto'
import {buttons,joystick,contact} from './touch.mjs'

const laneNames=['stick','A','B','C']
const bits=[0,1,2,4]
const norm=a=>(a%360+360)%360
const roster=f=>f.players.map(p=>p.attrs+Number(p.active)).join()
export const LIMITS={age:55,lag:65,silence:80,lease:155,ttl:60000,ack:160,hard:350,charge:650}

export function validateIntent(c){
  const {angle=0,amount=0,mask=0,power=0}=c
  if(!Number.isFinite(angle)||!Number.isFinite(amount)||amount<0||amount>1||
    amount>0&&amount<.13||!Number.isInteger(mask)||mask<0||mask>7||
    ![0,1,2,4].includes(mask)||!Number.isInteger(power)||power<0||power>30||power&&!mask)
    throw Error('Tham số cần, nút hoặc lực không hợp lệ')
  const {selected,owner,att}=c.expect||{}
  for(const id of [selected,owner])if(id!==undefined&&id!==null&&(!Number.isInteger(id)||id<0||id>21))throw Error('Sai ô cầu thủ')
  if(att!==undefined&&typeof att!=='boolean')throw Error('Sai trạng thái tấn công')
  return {angle:norm(angle),amount,mask,power,expect:{selected,owner,att}}
}
function valid({selected,owner,att},f){
  return (selected===undefined||selected===f.selected)&&(att===undefined||att===f.att)&&
    (owner===undefined||(owner===null?!f.owners.length:f.owners.length===1&&owner===f.owners[0]))
}

// A full target state replaces its predecessor. A key belongs to its own
// contact for its entire lifetime, even if another finger is lifted first.
export class Continuous {
  constructor(bridge,log,now=()=>performance.now()){
    this.bridge=bridge;this.log=log;this.now=now
    this.session=null;this.held=new Set();this.pending=new Map();this.history=[]
    this.tracking=240;this.seq=0;this.last=null;this.stats={}
  }
  get active(){return this.session!==null}
  arm(s,mode,deadline=this.now()+LIMITS.ttl){
    if(!Number.isFinite(deadline)||deadline<=this.now()||deadline-this.now()>900000)throw Error('Sai thời hạn phiên')
    if(!s?.ready||this.now()-s.ms>LIMITS.age||!this.bridge.writable()||s.frame.mask||s.frame.mag||
      !['training','offline22'].includes(mode)||s.frame.count!==(mode==='training'?12:22))
      throw Error('Cần đúng chế độ, dữ liệu mới và không có chạm')
    if(this.active)throw Error('Kênh liên tục đã có người dùng')
    const key=randomUUID()
    this.io=this.bridge.input(()=>{if(this.session===key)this.stop('channel')})
    this.session=key;this.until=deadline;this.seq=0;this.x=null;this.last=s
    this.history=[];this.pending.clear();this.target=null;this.blocked=0;this.power=0
    this.stick=null;this.pad=false;this.padUp=-Infinity;this.lastRecenter=-Infinity
    this.epoch=s.diag.epoch;this.players=roster(s.frame);this.outcomes=[]
    this.stats={sent:0,matched:0,replaced:0,timeout:0,aborted:0,skipped:0,deferred:0,delays:[],releases:0}
    this.opened=this.now();this.unconfirmed=0
    this.log('rt-open',{mode,tick:s.frame.tick})
    return {key,epoch:this.epoch,tick:s.frame.tick}
  }
  status(){
    const {delays,...stats}=this.stats
    return {active:this.active,seq:this.seq,held:[...this.held],pending:[...this.pending.keys()],
      target:this.target,blocked:this.blocked,stats,remaining:this.active?Math.max(0,this.until-this.now()):0,
      last:this.history.slice(-6).reverse()}
  }
  event(name,values){
    const e={name,seq:this.seq,tick:this.last?.frame.tick,time:this.now(),...values}
    this.history.push(e);if(this.history.length>40)this.history.shift()
    this.log('rt-'+name,e)
  }
  accept(c,s,mode='normal'){
    if(!this.active||c.key!==this.session)throw Error('Phiên điều khiển không còn hiệu lực')
    if(!Number.isSafeInteger(c.seq)||c.seq<=this.seq)throw Error('Sai thứ tự lệnh')
    const target=validateIntent(c)
    const idle=!target.amount&&!target.mask
    if(!idle){
      if(!s?.ready||!this.guard(s,mode)||this.now()-s.ms>LIMITS.age||s.diag.backlog>LIMITS.lag||
        c.epoch!==s.diag.epoch||!Number.isSafeInteger(c.tick)||c.tick>s.frame.tick||s.frame.tick-c.tick>4)
        throw Error('Lệnh dựa trên mẫu cũ hoặc khác đoạn')
      if(!valid(target.expect,s.frame))throw Error('Tình huống đã đổi')
      if(target.power && !(this.blocked&target.mask) && (!s.frame.att ||
        (!this.held.size&&s.frame.power)))throw Error('Chưa sẵn sàng tích lực')
    }
    if(this.target&&!this.target.used)this.stats.skipped++
    this.seq=c.seq
    this.target={...target,seq:c.seq,at:this.now(),basis:c.tick,used:false}
    if(target.amount)this.stick={angle:target.angle,amount:target.amount,at:this.target.at}
    else this.stick=null
    this.blocked&=target.mask
    if(idle){this.clear('neutral');this.blocked=0}
    return {seq:this.seq,tick:s?.frame.tick}
  }
  finish(k,result,extra={}){
    const prior=this.pending.get(k)
    if(!prior)return
    this.pending.delete(k);this.stats[result]++
    const delay=this.now()-prior.at
    if(result==='matched'){
      if(!k&&prior.edge==='move')this.steered=true
      if(!k)this.unconfirmed=0
      this.stats.delays.push(delay)
      if(this.stats.delays.length>200)this.stats.delays.shift()
    }
    this.event(result,{...prior,delay,...extra})
  }
  send(k,edge,xy,why='intent'){
    const now=this.now(),f=this.last.frame
    const id=edge==='down'?this.tracking++:0
    if(this.tracking>32000)this.tracking=240
    this.io.send(contact(k,edge,xy,id))
    if(edge==='up')this.held.delete(k)
    else this.held.add(k)
    if(k===0){
      this.x=xy
      if(edge==='down'){
        this.steered=false
        this.centerTick=f.tick;this.centerTime=now
        this.event('stick-down',{tracking:id,selected:f.selected})
        return
      }
    }
    const t=this.target
    const evt={lane:laneNames[k],edge,why,seq:this.seq,at:now,from:f.tick,
      basis:t?.basis,angle:t?.angle,amount:t?.amount,power:k?this.power:0,selected:f.selected,owner:f.owners[0]??null}
    this.finish(k,'replaced')
    this.stats.sent++;this.pending.set(k,evt)
    this.event('sent',evt)
    if(k>0&&edge==='down'){
      this.started=now;this.att=f.att
    }
    if(k>0&&edge==='up'&&why!=='safety'&&why!=='stop'){
      this.outcomes.push({...evt,expires:now+520})
    }
  }
  // Invalidate the tactical order without replaying any part of it. The physical
  // contact stays exactly where it was, with its original expiry and ACK state.
  holdStick(s,why){
    if(!this.guard(s))return
    this.last=s
    if(s.usable)this.observe(s)
    if(!this.active)return
    this.target=null
    this.power=0
    this.blocked=0
    try{
      for(const k of [1,2,3])if(this.held.has(k))this.send(k,'up',null,why)
    }catch{this.stop('channel');return}
    if(this.held.has(0))this.event('stick-hold',{why,age:this.now()-this.stick.at,dt:s.dt,selected:s.frame.selected})
    else this.stick=null
  }
  support(on){
    if(!this.active||this.pad===on)return
    if(on&&(!this.held.has(0)||[1,2,3].some(k=>this.held.has(k)||this.pending.has(k))))return
    this.io.send(contact(3,on?'down':'up',[835,344],32200))
    this.pad=on
    if(!on)this.padUp=this.last.frame.tick
    this.log('support',{on,tick:this.last.frame.tick})
  }
  clearActions(why='action-reset'){
    if(!this.active)return
    this.support(false)
    this.blocked=0
    for(const k of [3,2,1]){
      if(!this.held.has(k))continue
      this.send(k,'up',null,why)
    }
    this.target=null;this.power=0
  }
  clear(why){
    if(!this.active)return
    try{this.support(false)}catch{this.event('fault',{lane:'support'})}
    if(this.target)this.target.used=true
    this.target=null;this.stick=null
    if(this.held.size)this.stats.releases++
    for(const k of [...this.held].sort((a,b)=>b-a)){
      try{this.send(k,'up',null,why)}catch{this.held.delete(k);this.event('fault',{lane:laneNames[k]})}
    }
    this.power=0;this.x=null
  }
  stop(reason='manual'){
    if(!this.active)return
    this.clear('stop')
    for(const k of this.pending.keys())this.finish(k,'aborted')
    this.session=null;this.io.close()
    this.event('closed',{reason,stats:this.status().stats})
  }
  guard(s,mode='normal'){
    if(!this.active)return false
    const now=this.now()
    if(!s||!s.frame.ok||s.frame.phase!==1||s.dt<0||!this.bridge.writable()||
      now>=this.until||now-s.ms>LIMITS.hard||s.diag.interval>LIMITS.hard||this.players!==roster(s.frame)){
      this.stop('phase-or-connection');return false
    }
    const architectural=mode==='architectural'
    if(!architectural&&(s.diag.epoch!==this.epoch||now-s.ms>LIMITS.silence||s.diag.interval>80||
      s.diag.backlog>LIMITS.lag||this.target&&now-this.target.at>LIMITS.lease||
      this.stick&&now-this.stick.at>LIMITS.lease)){
      if(this.target||this.held.size){
        this.blocked|=this.target?.mask||0
        this.event('interrupt',{age:now-s.ms,gap:s.diag.interval})
        this.clear('safety')
      }
      this.epoch=s.diag.epoch
      return false
    }
    if(architectural)this.epoch=s.diag.epoch
    return true
  }
  observe(s,mode='normal'){
    const f=s.frame,now=this.now()
    const ack=LIMITS.ack
    for(const [k,act] of this.pending){
      if(f.tick<=act.from)continue
      const isUp=act.edge==='up'
      const details={mask:f.mask,touch:f.touch,readPower:f.power,mag:f.mag,raw:f.angle,press:f.head?.[25769]}
      let match
      if(k)match=Boolean(f.mask&bits[k])!==isUp && Boolean(f.touch&bits[k])!==isUp &&
        !(isUp&&act.why==='no-pressure-echo'&&f.head?.[25769])
      else if(isUp)match=f.mag===0
      else{
        details.angleError=Math.abs(norm(360*f.angle/16384-act.angle+180)-180)
        details.magError=Math.abs(f.mag/16384-act.amount)
        match=f.angle>=0&&details.angleError<=4&&details.magError<=.035
      }
      if(match && (now-act.at<=ack||mode==='architectural'&&now-act.at<=LIMITS.hard))
        this.finish(k,'matched',{...details,late:now-act.at>ack})
      else if(k===0&&act.edge==='move'&&now-act.at>=LIMITS.silence&&now-act.at<ack&&
        this.held.size===1&&this.pending.size===1&&!touched(f)&&!this.target?.mask&&
        now-(this.lastRecenter??-Infinity)>1000){
        this.lastRecenter=now
        this.event('recenter',{from:act.from,delay:now-act.at,...details})
        this.clear('recenter')
        return
      }
      else if(now-act.at>ack){
        this.finish(k,'timeout',details)
        this.stop('ack-timeout');return
      }
    }
    this.outcomes=this.outcomes.filter(o=>{
      if(o.owner!==null&&!f.owners.includes(o.owner)&&o.lost==null){
        o.lost=f.tick;o.speed=f.ball[9]
      }
      if(o.selected!==f.selected&&o.changed==null){o.changed=f.tick;o.next=f.selected}
      if(now<o.expires)return true
      this.event('effect',o);return false
    })
  }
  update(s,mode='normal'){
    if(!this.active)return
    this.last=s
    if(!this.guard(s,mode))return
    if(mode!=='architectural'&&s.usable)this.observe(s,mode)
    if(!this.active||!this.target)return
    const f=s.frame,t=this.target
    if(!valid(t.expect,f)||(!t.used&&f.tick-t.basis>4)){
      this.event('invalidated',{basis:t.basis});this.clear('safety');return
    }
    if([...this.held].some(k=>k>0) && this.att!==f.att){
      this.blocked|=t.mask
    }
    if(!s.ready){
      if(!s.usable){this.blocked|=t.mask;this.clear('safety');return}
      // Allow releases on a partially aligned mask but never start a new DOWN.
    }
    try{
      if(this.now()-this.opened<42)return
      if(s.ready)t.used=true
      const requested=t.mask&~this.blocked
      for(let k=1;k<=3;k++){
        if(!this.held.has(k))continue
        const charged=this.power>0&&f.power>=this.power
        const expiry=this.power>0&&this.now()-this.started>LIMITS.charge
        if(!(requested&bits[k])||charged||expiry){
          if(charged||expiry)this.blocked|=bits[k]&t.mask
          this.send(k,'up',null,charged?'power':expiry?'limit':'intent')
        }
      }
      if(!t.amount&&this.held.has(0))this.send(0,'up',null)
      if(!s.ready)return
      if(t.amount){
        const pos=joystick(t.angle,t.amount)
        if(!this.held.has(0)){
          if(!this.pending.has(0))this.send(0,'down',[202,533])
        }else if(f.tick>this.centerTick&&this.now()-this.centerTime>=28&&
          (pos[0]!==this.x[0]||pos[1]!==this.x[1])){
          // One unconfirmed MOVE per contact. A newer intent can replace the waiting
          // destination. Neither button events nor a release wait for this echo.
          const prior=this.pending.get(0)
          if(!prior)this.send(0,'move',pos)
          else if(this.unconfirmed<2&&f.tick-prior.from>=3&&this.now()-prior.at>=40){
            this.unconfirmed++
            this.send(0,'move',pos,'newer')
          }else this.stats.deferred++
        }
      }
      this.power=t.power
      for(let k=1;k<=3;k++){
        if(!this.pad&&t.mask&bits[k]&&!(this.blocked&bits[k])&&!this.held.has(k)&&!this.pending.has(k)){
          if(f.mask||f.touch||t.power&&(!f.att||f.power))continue
          this.send(k,'down',buttons[laneNames[k]])
        }
      }
    }catch(e){this.stop(e.message)}
  }
}
function touched(f){return f.mask||f.touch||f.power}
