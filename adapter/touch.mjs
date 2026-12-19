// Native touchscreen only. A gesture is bounded even if the telemetry stream stops.
export const buttons={A:[1183,631,1],B:[1020,630,2],C:[1183,468,4]}
function range(x,min,max){
  if(!Number.isFinite(x)||x<min||x>max)throw Error('Tham số ngoài phạm vi')
  return x
}
export function joystick(deg,amount){
  const a=range(deg,-360,360)*Math.PI/180
  const radius=range(amount,.13,1)*111
  return [Math.round((179+radius*Math.cos(a)+.5)*1280/1136),
          Math.round((473+radius*Math.sin(a)+.5)*720/640)]
}
export function contact(slot,type,xy,tracking=135+slot){
  const b=Buffer.alloc(8)
  b[0]=slot;b[1]={down:1,move:2,up:3}[type]
  if(type!=='up'){b.writeUInt16LE(xy[0],2);b.writeUInt16LE(xy[1],4)}
  if(type==='down')b.writeUInt16LE(tracking,6)
  return b
}
export class Touch {
  constructor(bridge,log){
    this.bridge=bridge;this.log=log;this.held=new Set();this.timers=[]
    this.armed=false;this.action=null
  }
  arm(s,mode){
    if(!s?.ready || performance.now()-s.ms>65 || !this.bridge.writable())throw Error('Cần dữ liệu trực tiếp ổn định')
    if(!['training','offline22'].includes(mode)||s.frame.count!==(mode==='training'?12:22))throw Error('Số người khác chế độ đã xác nhận')
    this.stop()
    this.channel=this.bridge.input(()=>this.stop('Ngắt kênh cảm ứng'))
    this.armed=true;this.epoch=s.diag.epoch;this.until=performance.now()+60000
    this.roster=s.frame.players.map(p=>p.attrs+Number(p.active)).join()
    this.log('arm',{mode,tick:s.frame.tick})
  }
  send(k,type,xy){
    this.channel.send(contact(k,type,xy))
    if(type==='down')this.held.add(k)
    if(type==='up')this.held.delete(k)
  }
  stop(reason='Khóa tay'){
    for(const t of this.timers)clearTimeout(t)
    this.timers=[]
    for(const k of [...this.held].sort().reverse()){
      try{this.send(k,'up')}catch{}
    }
    this.held.clear()
    this.channel?.close();this.channel=null
    if(this.armed)this.log('stop',{reason,unfinished:this.action})
    this.armed=false;this.action=null
  }
  after(ms,fn){
    this.timers.push(setTimeout(()=>{try{fn()}catch(e){this.stop(e.message)}},ms))
  }
  execute(s,{angle=0,amount=0,button='',power=0,hold=180,duration=600}){
    const now=performance.now(), f=s?.frame
    if(!this.armed||!this.bridge.writable()||!s?.ready||s.diag.epoch!==this.epoch||now-s.ms>55||now>=this.until)
      throw Error('Kênh đã khóa hoặc dữ liệu chưa đủ mới')
    if(this.action||f.mask||f.mag)throw Error('Đang có thao tác')
    if(typeof button!=='string'|| !Object.hasOwn(buttons,button) && button!=='')throw Error('Nút không hợp lệ')
    range(amount,0,1);range(angle,-360,360)
    if(!Number.isInteger(power))throw Error('Lực phải là số nguyên')
    if(!button && !amount)throw Error('Chọn hướng hoặc nút')
    if(power && (!button || !f.att || f.power>0))throw Error('Chưa thể tích lực')
    range(power,0,30);range(hold,65,900);range(duration,100,1800)
    const xy=amount?joystick(angle,amount):null
    const a=this.action={angle,amount,button,power,hold,duration,slot:amount?1:0,start:now,
      tick:f.tick,selected:f.selected,owners:f.owners,att:f.att,initialSpeed:f.ball[9],epoch:s.diag.epoch}
    this.log('command',{...a})
    const press=()=>{
      if(!button || this.action!==a || a.interrupted)return
      a.press=performance.now()
      this.send(a.slot,'down',buttons[button])
      this.after(power?650:hold,()=>this.release(a,power?'timeout':'duration'))
    }
    try{
      if(xy){
        this.send(0,'down',[202,533])
        this.after(35,()=>{a.move=performance.now();this.send(0,'move',xy)})
        if(button)this.after(90,press)
        this.after(duration+35,()=>{a.stickDue=true;this.liftStick(a)})
      }else press()
      this.after(2500,()=>{if(this.action===a)this.stop('Hết thời gian xác nhận')})
    }catch(e){this.stop(e.message);throw e}
    return a.tick
  }
  liftStick(a){
    if(this.action===a && a.stickDue && !this.held.has(1) && this.held.has(0)){
      this.send(0,'up');a.stickUp=performance.now()
    }
  }
  release(a,why){
    if(this.action!==a||a.up!==undefined||!this.held.has(a.slot))return
    a.up=performance.now();a.release=why
    this.send(a.slot,'up');this.liftStick(a)
  }
  guard(s){
    if(!this.armed)return
    const now=performance.now()
    if(!s||!this.bridge.writable()||now>=this.until||now-s.ms>350||s.diag.interval>350||s.frame.phase!==1||
       !s.frame.ok||s.dt<0||s.frame.players.map(p=>p.attrs+Number(p.active)).join()!==this.roster){
      this.stop('Đổi pha, mất kết nối hoặc hết hạn')
      return
    }
    const disturbed=now-s.ms>80 || this.epoch!==s.diag.epoch || s.diag.backlog>65 || s.diag.interval>80
    this.epoch=s.diag.epoch
    if(disturbed && this.action){
      const a=this.action
      a.interrupted=true
      if(this.held.size){
        // Cancel any pending MOVE or DOWN, lift in reverse order. No retries.
        this.timers.forEach(clearTimeout);this.timers=[]
        for(const k of [...this.held].sort().reverse()){
          try{this.send(k,'up')}catch{this.stop('Mất kênh chạm');return}
          if(k===0 && a.amount)a.stickUp=now
          else a.up=now
        }
        a.release='safety'
      }
    }
  }
  update(s){
    this.guard(s)
    const a=this.action
    if(!a)return
    const f=s.frame,t=s.ms
    if(a.move && a.stickMs==null && !a.stickUp && f.mag>0 && f.angle>=0){
      a.stickMs=t-a.move;a.readMag=f.mag;a.readAngle=f.angle
      a.angleError=Math.abs(((f.angle*360/16384-a.angle+900)%360)-180)
      a.magError=Math.abs(f.mag/16384-a.amount)
    }
    if(a.press && f.mask&buttons[a.button][2]){
      if(a.downMs==null){a.downMs=t-a.press;a.downTick=f.tick}
      // The persistent LDPlayer channel often returns UP in this same charge step.
      if(a.power && f.power>=a.power)this.release(a,'target')
    }
    if(a.power&&a.press&&a.up==null&&f.att!==a.att)this.release(a,'mode')
    if(a.up && a.upMs==null && !f.mask && t>=a.up){
      a.upMs=t-a.up;a.upTick=f.tick;a.readPower=f.power
    }
    if(a.stickUp && !f.mag && a.neutralMs==null)a.neutralMs=t-a.stickUp
    if(a.owners.length===1 && !f.owners.includes(a.owners[0]) && !a.lostTick){
      a.lostTick=f.tick;a.ballSpeed=f.ball[9]
    }
    if(f.selected!==a.selected && !a.changeTick){a.changeTick=f.tick;a.next=f.selected}
    const end=Math.max(a.up||0,a.stickUp||0)
    if(end && !this.held.size && t-end>480){
      const ok=(!a.amount || (a.neutralMs!=null && a.angleError<=4 && a.magError<=.035)) &&
        (!a.button || (a.downMs!=null && a.upMs!=null)) && (!a.power || Math.abs(a.readPower-a.power)<=1)
      this.log('feedback',{...a,ok:!!ok && a.release!=='safety',endTick:f.tick})
      this.timers.forEach(clearTimeout);this.timers=[];this.action=null
      if(f.mask||f.mag)this.stop('Chưa xác nhận trạng thái nhả')
    }
  }
}

