import {angle,control,dist,inside,point,reach,clamp} from './space.mjs'
import {forecast,horizon,offside,windowAt} from './territory.mjs'
import {gain,project} from './search.mjs'
import {delta} from './finishing.mjs'
import {liftB,passRow} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import {Q} from '../engine/index.mjs'
import {strength} from './passing.mjs'

// Geometric opportunity units, not xG. A covered position retains the
// potential of reaching the goal mouth via another action.
export function valueAt(s,at,t=0,own=true){
 const w=windowAt(s,at,t,own),d=dist(at,[0,(own?1:-1)*57*s.sign])
 const range=clamp(d/40,0,1)
 return range*2*Math.atan2(4,d)/Math.PI+(1-range)*w.width*Math.sqrt((w.open+.25)/8.25)
}
export function cell(s,at,t=0,height=0){
 const a=control(s,at,t,height),b=control(s,at,t,height,true)
 const value=valueAt(s,at,t),loss=valueAt(s,at,t,false)
 return {value,loss,margin:[b.margin,a.margin],a,b}
}
export function pitch(s,t){
 const cols=27,rows=18,values=[]
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const at=[(j+.5)*76/rows-38,((i+.5)*114/cols-57)*s.sign]
  const {value,loss,a,b}=cell(s,at,t)
  values.push([a.margin,b.margin,value,a.u,a.v,a.us,a.them,loss,value-loss])
 }
 return {rows,cols,horizon:t,values}
}
const position=(s,a,t)=>forecast(a,t)
function orders(s,t){
 const cache=s.orders??=new Map()
 if(!cache.has(t))cache.set(t,s.people.filter(a=>a.valid&&a!==s.me).map(a=>project(a,t)))
 return cache.get(t)
}
// Work backwards from promising finishing positions to a reachable
// receiver, then let the real launch model verify any proposed command.
export function outlets(s,from){
 const out=[]
 for(const a of s.friends){
  if(a===s.me||!a.valid||!a.p.slot)continue
  const feet=position(s,a,45)
  if(!inside(feet))continue
  const len=dist(from,feet)
  if(len<1)continue
  const eta=17+strength(len,s.f.ground)+Math.ceil(len/.25)
  const lead=point(feet,s.end,Math.min(dist(feet,s.end)/2,a.v*Math.min(45,eta)))
  let best
  for(const at of [feet,lead]){
   const q=cell(s,at,eta),us=reach(a,...at),free=q.a.them-Math.max(us,eta)
   const v=gain(q.value,valueAt(s,from),eta)
   if(!best||v>best.v)best={at,free,v}
  }
  out.push({id:a.id,feet,lead,len,...best})
 }
 return out.sort((a,b)=>Number(b.free>0)-Number(a.free>0)||b.v-a.v||b.free-a.free||a.id-b.id)
}
function timeToFace(a,at,to){
 return Math.ceil(Math.abs(delta(angle(at,to),a.p.angle*360/16384-180))*16384/(360*64))
}
// One projected response has to work for both the current orders and a
// defender who can abandon his route early. No unobserved pass is executable.
function continuation(s,z,holder,from,available,base,turn){
 const t=z.time,foes=orders(s,t).filter(q=>!q.own)
 let best=null
 function consider(to,a,wind,flight,row){
  if(!inside(to)||wind>=available||t+wind+flight>390)return
  const end=t+wind+flight,values=[valueAt(s,to,end),valueAt(s,to,end)]
  const upper=gain(values[0],base,end)
  if(upper<=Math.max(best?.floor??-Infinity,Math.min(...z.payoff)))return
  let slack=391
  for(let i=1;i<=5;i++){
   const k=Math.ceil(flight*i/5),j=wind+k
   const at=i===5?to:point(from,to,row?Math.min(dist(from,to),row.y[k-1]/Q):dist(from,to)*i/5)
   for(const q of foes){
    const m=Math.min(reach(q,...at,true)-j,reach(q,...at)-t-j)
    if(m<=0)return
    slack=Math.min(slack,m)
   }
  }
  const extra=a===holder?0:Math.max(0,timeToFace(a,to,s.end)-flight-slack)
  const payoff=values.map((v,i)=>gain(v*horizon/(horizon+extra),base,end))
  const floor=Math.min(...payoff)
  if(floor>Math.max(best?.floor??-Infinity,Math.min(...z.payoff))){
   const kind=a===holder?'Dẫn tiếp':wind===0?'Nhả một chạm':'Chuyền tiếp'
   best={floor,payoff,move:{id:a.id,to,kind,t:end,margin:slack,estimated:true}}
  }
 }
 const run=30
 if(turn<available)for(const dir of [0,-60,60]){
  const theta=(angle(from,s.end)+dir)*Math.PI/180
  const r=Math.max(0,holder.r[run]-.5)
  consider([from[0]-r*Math.sin(theta),from[1]+r*Math.cos(theta)],holder,turn,run)
 }
 for(const m of s.outlets){
  if(m.id===holder.id)continue
  const a=s.people.find(x=>x.id===m.id)
  const to=position(s,a,t+30),len=dist(from,to)
  if(len<1||offside(s,to,t,from))continue
  const n=strength(len,s.f.ground),row=passRow(liftB(n),s.f.ground)
  const wind=Math.max(0,n+17-(z.receiver!=null?t-z.when:0),timeToFace(holder,from,to)-t)
  if(wind>=available)continue
  let j=0
  while(j<179&&row.y[j]<len*Q)j++
  if(j<179)consider(to,a,wind,j+1,row)
 }
 return best
}
export function evaluate(s,z,base,history){
 const at=z.to,t=z.time,holder=s.people.find(a=>a.id===(z.receiver??s.me.id))
 const space=cell(s,at,t,z.arrivalHeight??0)
 const slack=z.key?[Math.min(z.opening,z.margin),Math.min(z.opening,z.fast)]:[z.margin,z.opening]
 const travel=z.receiver!=null?t-z.when:0
 // Credit rotation during flight. Pose delay and facing cost are charged
 // once, here, and kept even if there is a promising continuation.
 // Steering actions pay the engine's real turn time too. This keeps a
 // tactical target from winning solely because it is geometrically close
 // when reaching it would require an abrupt joystick reversal.
 const turn=z.receiver==null?Math.max(0,z.turnTicks??0):Math.max(0,z.turnTicks-travel)
 const turnDebt=slack.map(m=>Math.max(0,turn-Math.max(0,m)))
 const lost=valueAt(s,z.lossAt??at,t,false)
 z.safe=slack.every(m=>m>0)
 z.slack=slack;z.progress=(at[1]-s.base[1])*s.sign
 z.space={value:space.value,loss:lost,control:space.margin,turn,turnDebt}
 z.payoff=slack.map((m,i)=>gain(m<=0?-lost:space.value*horizon/(horizon+turnDebt[i]),base,t))
 z.single=z.payoff.slice()
 const last=history.findLast(q=>q.id===z.receiver)
 z.cycle=!!last&&space.value<=valueAt(s,last.at)&&z.progress<=0
 if(z.safe){
  const follow=continuation(s,z,holder,at,Math.min(...slack),base,turn)
  if(follow){
   z.follow=follow.move;z.chain=[follow.move]
   z.payoff=follow.payoff.map((v,i)=>v-Math.max(0,gain(space.value,base,t)-z.single[i]))
  }
 }
 z.objective=z.follow?'Mở đường cho '+z.follow.kind.toLowerCase():z.lines>0?'Vượt tuyến':'Giữ quyền triển khai'
 z.net=((z.follow?.to??at)[1]-s.base[1])*s.sign
 return z
}
