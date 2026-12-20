import {dist} from './space.mjs'
import {delta} from './finishing.mjs'
import {Q} from '../engine/index.mjs'

// The owner of intention is independent of the owner of physical buttons.
// Never manufacture an acknowledged kick from a prediction.
export class Pilot {
 constructor(){this.reset()}
 reset(){
  this.route=this.armed=this.intent=this.last=null
  this.history=[];this.recent=[];this.event=null;this.press=null
 }
 observe(f,epoch){
  const p=f.players[f.selected],owner=f.owners[0]
  const key=[epoch,f.phase,f.count,p.team,f.sign[p.team]].join('/')
  if(!f.ok||f.phase!==1||this.last?.key!==key||f.tick<this.last.tick||f.tick-this.last.tick>15)this.reset()
  if(this.last?.tick===f.tick&&this.last.id===p.id)return
  const ev=f.ev?.subarray(4,40).toString('hex')
  const changed=this.event!=null&&this.event!==ev
  const ours=f.players[f.who]?.team===p.team
  if((changed&&!ours)||(owner!=null&&f.players[owner].team!==p.team)){
   this.route=this.intent=this.armed=null
   this.history=[];this.recent=[]
  }
  if(this.last?.id!==p.id||f.tick-this.last.tick>4)this.intent=null
  if(this.armed&&f.tick-this.armed.tick>130)this.armed=null
  if(changed&&ours&&[1,2,3,5,6,7].includes(f.code)){
   const armed=this.armed
   this.route=armed?.id===f.who&&armed.receiver!=null?armed:null
   this.armed=this.intent=null
  }
  const r=this.route
  if(r&&(f.tick-r.tick>390||owner!=null&&owner!==r.receiver&&owner!==r.id))this.route=null
  if(owner!=null&&p.team===f.players[owner].team||changed&&ours&&[1,2,3,5,6,7].includes(f.code)){
   const id=owner??f.who,q=f.players[id]
   if(this.history.at(-1)?.id!==id)this.history.push({id,at:[q.x/Q,q.y/Q],tick:f.tick})
   this.history=this.history.filter(x=>f.tick-x.tick<=390).slice(-8)
  }
  this.event=ev
  this.last={tick:f.tick,key,id:p.id}
 }
 commit(c){
  const d=this.recent.findLast(x=>x.tick===c.basis&&x.id===c.id&&x.n===c.n&&x.key===c.key&&x.receiver===c.receiver&&x.deg===c.deg)
  if(!d||this.armed||c.tick<c.basis||c.tick-c.basis>4)return false
  this.armed=d;this.intent=null;this.route=null;this.recent=[]
  return true
 }
 invalidate({basis,key}){
  const match=x=>x?.key===key&&x?.tick===basis
  if(match(this.armed))this.armed=null
  if(match(this.route))this.route=null
  if(match(this.intent))this.intent=null
  this.recent=this.recent.filter(x=>!match(x))
 }
 // The tactical objective can survive an actor switch. A command cannot.
 target(id){return this.route?.receiver===id?this.route.follow:null}
 pick(f,rows,guidedMode=false){
  const i=this.intent,top=rows[0]
  if(!top){
   this.intent=null
   return {phase:'wait',since:f.tick,until:f.tick,why:'Không có ứng viên',
    retained:false,goal:null,previous:i?.kind}
  }
  const exact=i&&rows.find(z=>z.safe&&(!guidedMode||(!z.dominated&&
    (!i.key||z.receiver===i.receiver&&z.shot===i.shot&&(!z.cycle||top.cycle))))&&(i.key?z.retested:
    z.kind===i.kind&&!z.key&&Math.abs(delta(z.deg,i.deg))<1))
  // Keep a viable carry lane when the tactical target changes. The nearest
  // candidate may be 30 degrees away because carry() uses a finite heading
  // lattice. Replacing it is allowed only when the new candidate's
  // turn-adjusted payoff is actually better.
  const carry=(!i?.key&&i?.kind==='Dẫn bóng')?
   rows.filter(z=>z.safe&&!z.key&&z.kind==='Dẫn bóng'&&
    Math.abs(delta(z.deg,i.deg))<=45)
    .sort((a,b)=>Math.abs(delta(a.deg,i.deg))-Math.abs(delta(b.deg,i.deg)))[0]:null
  const old=exact??carry
  let z=top,why=i?'Mục tiêu cũ không còn khả thi':'Mở phương án'
  if(old&&(!top.shot||old.shot)){
   const angle=f.angle*360/16384
   const turning=f.mag>0&&Math.abs(delta(angle,old.deg))>4
   const pending=i.key&&f.tick<i.until&&(!i.latest||f.tick<=i.latest)
   const run=!i.key&&f.tick<i.until&&old.kind==='Dẫn bóng'
   // Retain a freshly verified kick through alignment. For steering retain
   // only while scenario ranges overlap and the exit has not been reached.
   if(pending||(run&&!top.key&&Math.min(...top.payoff)<=Math.max(...old.payoff)&&
     dist([f.players[f.selected].x/Q,f.players[f.selected].y/Q],i.to)>.5)){
    z=old;why=pending?(turning?'Chờ cần vào hướng':'Chờ nhấn nút'):'Giữ hành lang'
   }else why='Đánh giá lại sau di chuyển'
  }
  if(z.shot&&z!==old)why='Có đường sút khả thi'
  const same=z===old&&f.tick<i.until
  const since=same?i.since:f.tick
  const life=z.key?Math.max(1,z.when-z.n):z.time
  const until=same?i.until:Math.min(z.latest??Infinity,f.tick+life)
  if(z!==top)rows.unshift(...rows.splice(rows.indexOf(z),1))
  const {key,n,deg,receiver,intended,aimPoint,target,latest,kind,shot}=z
  this.intent=z.safe&&!z.intercept?{id:f.selected,tick:f.tick,since,until,key,n,deg,receiver,
   intended,aimPoint,target,latest,kind,shot,to:same?i.to:z.to,follow:z.follow}:null
  if(this.intent?.key){
   this.recent.push(this.intent)
   this.recent=this.recent.filter(x=>f.tick-x.tick<=4)
  }
  return {phase:z.key?'aim':z.intercept?'receive':'steer',since,until,why,
   retained:same,goal:z.objective,previous:i?.kind,via:this.route?.id}
 }
}
