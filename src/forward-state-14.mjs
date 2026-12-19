// One integer clock. Player and ball coordinates stay in native units. Only
// the spatial view and public target points use pitch units.
import {Q,readQueues,resolve} from '../engine/index.mjs'
import {build,clamp,xy,reach} from './space.mjs'
import {order,tables} from '../engine/core/scratch/DLS27-field-167/read.mjs'
import {cap,velocity,arrival,free,flightLimit,reachHeight} from '../engine/core/scratch/DLS27-field-167/predict.mjs'
import {speed,to,wrap} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import clips from '../engine/core/scratch/DLS27-forecast-167/clips.json' with {type:'json'}
import {ramp,smoothTurn,request} from '../engine/core/scratch/DLS27-reactions-167/model.mjs'
import {groups} from '../engine/core/scratch/DLS27-contact-167/load.mjs'

const T=Math.trunc
export const pos=b=>[b[0]/Q,b[1]/Q]
export const units=at=>at.map(x=>Math.round(x*Q))
const pair=p=>[p.x,p.y]
export const side=(s,id)=>id==null?'free':s.players[id].team===s.team?'ours':'opponent'

export function initialState(f,config={}){
 const g=build(f),team=g.us,owner=f.owners.length===1?f.owners[0]:null
 const shapes=new Map(g.people.map(a=>[a.id,{r:a.r,drift:a.drift,v:a.v,valid:a.valid}]))
 const players=f.players.map(p=>{
  if(!p.active)return {id:p.id,team:p.team,slot:p.slot,active:false}
  const {w,c,s,u,...current}=p
  const k=c(0x961),group=groups[p.anim]
  const locked=k>0&&k<=55&&['CONTROL','KICK','GKSAVE','TACKLE'].includes(group)
  const D=clamp(p.D,0,18)
  return {...current,raw:Buffer.from(p.raw),anchor:p.point.slice(),has:p.id===owner,u:Buffer.from(u.subarray(0,128)),
   orders:Array.from({length:D},(_,i)=>order(p,D-i-1)),latency:D,
   role:'observed',plan:[...p.goal,p.target],observedTask:p.task,
   lock:locked?{due:f.tick+k,group,clip:p.anim,kind:c(0x960),
     point:[w(0x988),w(0x98c),w(0x990)],release:group==='KICK'?resolve(f,p.id):null}:null}
 })
 // The native helpers only consult these bytes for calibration, size, flags,
 // foot and tables. Never expose player read closures or a root frame to search.
 const head=Buffer.alloc(f.head.length)
 f.head.copy(head,0,0,256)
 f.head.copy(head,11520,11520,14648)
 for(const p of players){
  const o=25608+256+512*p.id+508
  head[o]=f.head[o];head[o+1]=f.head[o+1]
 }
 const state={players,team,sign:g.sign,signs:f.sign.slice(),selected:f.selected,
  phase:f.phase,tick:f.tick,time:0,head,tab:tables(f),shapes,ground:f.ground.slice(),
  ball:f.ball.slice(),owner,queues:readQueues(f),possession:null,flight:null,
  controlReady:f.mask===f.touch&&(owner==null||f.players[owner].team!==team||owner===f.selected),
  terminal:false,history:[],corridor:[],contactEvent:null,
  uncertaintyTicks:config.uncertaintyTicks??0,assist:config.assist??2,
  inputDelay:config.inputDelay??2,lookahead:config.lookahead??180,
  contested:f.owners.length>1?f.owners.slice():[],handoff:null}
 state.possession=state.contested.length?'contested':side(state,owner)
 if(state.contested.length)state.controlReady=false
 return refresh(state)
}

export function native(s){
 return {players:s.players,ball:s.ball,sign:s.signs,phase:s.phase,ground:s.ground,
  head:s.head,tick:s.tick,selected:s.selected,ok:true}
}

// All writes during a step target a branch-private player or a replaced array.
// The calibrated tables, immutable queue entries and clip records may be shared.
export function fork(s){
 const {actors,...rest}=s
 return {...rest,players:s.players.map(p=>p.active?{...p,orders:p.orders.slice()}:p),
  ball:s.ball.slice(),queues:{...s.queues},corridor:s.corridor.slice()}
}
export function ownerOf(s,id){
 s.owner=id;s.possession=side(s,id);s.contested=[]
 for(const p of s.players)if(p.active)p.has=p.id===id
 if(id!=null)s.flight=null
}

// Stateful equivalent of route(), retaining residual velocity, body rotation,
// smooth turn and the unconsumed order suffix across action boundaries.
function move(p,override){
 p.orders.push(p.plan)
 const delayed=p.orders.shift()
 const [gx,gy,raw]=override??delayed
 const goal=[gx,gy],target=clamp(raw,0,16384)
 p.goal=goal;p.target=target
 if(p.delay>0){
  // Only the pose endpoint is known. Interpolate to it exactly once.
  const d=p.delay--
  p.vx=d===1?p.vel[0]:T((p.end[0]-p.x)/d)
  p.vy=d===1?p.vel[1]:T((p.end[1]-p.y)/d)
  p.x=d===1?p.end[0]:p.x+p.vx;p.y=d===1?p.end[1]:p.y+p.vy
 }else{
  const c=clips.variants[p.anim],supported=!p.special&&[2,3].includes(p.mode)&&c&&c[0]>0
  const offset=supported?c[1]:0,a=(p.angle+offset)&16383
  const bearing=gx===p.x&&gy===p.y?a:to(pair(p),goal)
  const turn=clamp(wrap(bearing-a),-64,64)
  const heading=supported&&p.mode===2?bearing:(a+turn)&16383
  p.angle=(heading-offset)&16383;p.turn=turn;p.smooth=smoothTurn(p.smooth,turn)
  p.run=cap(p,ramp(p,Math.max(0,p.run),target),p.smooth)
  p.drift=p.drift.map(x=>T(3*x/4))
  if(supported){
   ;[p.vx,p.vy]=velocity(p,p.run,heading)
  }else{
   // No locomotion clip available. Do not integrate a fixed root velocity
   // indefinitely or use velocity as the residual from the native blend.
   const v=target||p.run?speed(p,p.run)??0:0
   p.vx=T(v*Math.sin(heading*Math.PI/8192))+p.drift[0]
   p.vy=-T(v*Math.cos(heading*Math.PI/8192))+p.drift[1]
   p.approximatePose=true
  }
  p.x+=p.vx;p.y+=p.vy
 }
 p.old=[p.vx,p.vy];p.blend=0
 if(!p.delay){p.end=pair(p);p.vel=p.old}
 p.speed=T(Math.hypot(p.vx,p.vy))
 if(p.eta>0&&p.eta<390)p.eta--
 p.pred=[p.x+15*p.vx,p.y+15*p.vy]
}
export function forecastPose(p,t,immediate=false){
 const q={...p,orders:p.orders.slice()}
 for(let j=0;j<t;j++)move(q,immediate?q.plan:null)
 return q
}

export function advancePlayers(s,override){
 for(const p of s.players)if(p.active)move(p,p.id===s.selected?override:null)
 s.time++;s.tick++
}

export function limit(s,p){
 const f=native(s)
 // Do not carry an observed special leader flag through a reassignment.
 return s.time&&s.head[192+12*p.team]===167&&s.head.readInt32LE(216)?
  reachHeight(f,p,{gate:false}):flightLimit(f,p)
}
export function refresh(s){
 s.actors=s.players.filter(p=>p.active).map(p=>{
  const wait=p.delay,t=Math.max(wait,p.orders.length),end=t>wait?forecastPose(p,t):null
  const base=[wait,p.end[0]/Q,p.end[1]/Q,p.vel[0]/Q,p.vel[1]/Q]
  const keep=end?[t,end.x/Q,end.y/Q,end.vx/Q,end.vy/Q]:base
  return {...s.shapes.get(p.id),p,id:p.id,team:p.team,slot:p.slot,own:p.team===s.team,
   xy:xy(p),x:p.x/Q,y:p.y/Q,vx:p.vx/Q,vy:p.vy/Q,task:p.task,role:p.role,has:p.has,
   delay:wait,base,keep,h:limit(s,p)/Q,scheduled:p.lock?p.lock.due-s.tick:0,
   contact:p.lock?pos(p.lock.point):null}
 })
 return s
}
export function view(s){
 return {people:s.actors,me:s.actors.find(a=>a.id===s.selected),sign:s.sign,
  friends:s.actors.filter(a=>a.own),foes:s.actors.filter(a=>!a.own),end:[0,s.sign*57]}
}

// ETA is a nomination only. The physical contact check runs after motion.
export function race(s){
 const f=native(s),path=free(f,s.lookahead),ranks=[]
 for(const p of s.players){
  if(!p.active||p.id===s.flight?.source&&!s.flight.separated||!s.shapes.get(p.id).valid)continue
  const options={tables:s.tab,limit:limit(s,p),locked:!s.time}
  const early=arrival(f,p,path,options)
  const d=Math.max(p.delay,p.orders.length)
  let kept=early
  if(d>p.delay&&!early?.lock&&p.id!==s.selected){
   const future=forecastPose(p,d)
   kept=arrival(f,{...p,delay:d,end:future.end,vel:future.vel},path,options)
  }
  const a=kept??early
  if(!a||a.k<1||a.k>=path.n)continue
  ranks.push({id:p.id,k:a.k,point:path.ball[a.k].slice(0,3),locked:!!a.lock,
   redirect:early?.k??null,retained:kept?.k??null})
 }
 return ranks.sort((a,b)=>a.k-b.k||a.id-b.id)
}

function assign(p,role,goal,task,target){
 p.role=role;p.task=task;p.point=goal;p.plan=[...goal,target]
}
// Bounded shooting method for the request magnitude. Project the residual
// orders as well as the new goal. Turning can make the objective non-monotone,
// so retain the best physical miss across the search, including both endpoints.
export function meet(p,goal,k,immediate=false){
 const dx=goal[0]-p.x,dy=goal[1]-p.y
 let best=Infinity,run=0,lo=0,hi=16384
 function evaluate(target){
  const q={...p,orders:p.orders.slice(),plan:[...goal,target]}
  for(let t=0;t<k;t++)move(q,immediate?q.plan:null)
  const x=goal[0]-q.x,y=goal[1]-q.y,d=x*x+y*y
  if(d<best){best=d;run=target}
  return dx*x+dy*y
 }
 evaluate(lo);evaluate(hi)
 for(let j=0;j<7;j++){
  const mid=(lo+hi)>>1
  if(evaluate(mid)>0)lo=mid
  else hi=mid
 }
 return run
}

function pressureTime(s,p,carrier){
 const a={...s.shapes.get(p.id),base:[p.delay,p.end[0]/Q,p.end[1]/Q,p.vel[0]/Q,p.vel[1]/Q]}
 const k=reach(a,carrier.x/Q,carrier.y/Q)
 const t=Math.min(k,p.latency)
 return reach(a,(carrier.x+carrier.vx*t)/Q,(carrier.y+carrier.vy*t)/Q)
}
export function react(s,ranks=[]){
 for(const team of [0,1]){
  const ps=s.players.filter(p=>p.active&&p.team===team)
  const carrier=s.players[s.owner],candidate=ranks.find(r=>s.players[r.id].team===team&&
   !s.players[r.id].lock&&!s.flight?.offside.includes(r.id))
  const rivals=ps.filter(p=>p.slot&&s.shapes.get(p.id).valid)
  const pressure=carrier&&carrier.team!==team?rivals.reduce((best,p)=>{
   const eta=q=>pressureTime(s,q,carrier)
   return !best||eta(p)<eta(best)?p:best
  },null):null
  for(const p of ps){
   if(p.lock)continue
   if(p.has){
    const goal=[0,57*Q*s.signs[team]]
    assign(p,'carrier',goal,0,8192)
   }else if(candidate?.id===p.id){
    p.eta=candidate.k
    const goal=candidate.point.slice(0,2)
    assign(p,'intercept',goal,4,meet(p,goal,candidate.k,p.id===s.selected))
   }else if(p===pressure){
    const goal=[carrier.x+carrier.vx*p.latency,carrier.y+carrier.vy*p.latency]
    assign(p,'pressure',goal,3,request(p,goal,3))
   }else if(p.role!=='observed'||p.task===4){
    p.eta=390
    const point=p.anchor??p.point
    assign(p,'recover',point,0,request(p,point,0))
   }
  }
 }
}

