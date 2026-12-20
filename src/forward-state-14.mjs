// One integer clock. Player and ball coordinates stay in native units. Only
// the spatial view and public target points use pitch units.
import {Q,readQueues,resolve} from '../engine/index.mjs'
import {build,clamp,xy,reach} from './space.mjs'
import {order,tables} from '../engine/core/scratch/DLS27-field-167/read.mjs'
import {cap,velocity,arrival,free,flightLimit,reachHeight} from '../engine/core/scratch/DLS27-field-167/predict.mjs'
import {speed,to,wrap,project} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import clips from '../engine/core/scratch/DLS27-forecast-167/clips.json' with {type:'json'}
import {ramp,smoothTurn,request,lineGoal,taskOrder} from '../engine/core/scratch/DLS27-reactions-167/model.mjs'
import {D2} from '../engine/core/scratch/DLS27-static-167/model.mjs'
import {groups} from '../engine/core/scratch/DLS27-contact-167/load.mjs'

const T=Math.trunc
// Native lengths are integers. Public positions are native/Q, clocks are
// integer simulation ticks. 391 is a censored ETA, never an arrival.
export const LAST_TICK=390,NO_ETA=LAST_TICK+1,REVIEW=15,GROUND_Z=4119,CONTROL_SPEED=12549
export const BUFFER_TICKS=105,MAX_POWER=30
export const defaults=Object.freeze({maxDepth:3,maxCandidates:8,maxTransitions:160,maxWorldTicks:null,
 horizon:LAST_TICK,halfLife:LAST_TICK,lookahead:180,inputDelay:2,assist:2,
 uncertaintyTicks:0,riskBudget:2})
export const pos=b=>[b[0]/Q,b[1]/Q]
export const units=at=>at.map(x=>Math.round(x*Q))
const pair=p=>[p.x,p.y]
export const side=(s,id)=>id==null?'free':s.players[id].team===s.team?'ours':'opponent'

// Require a decoded contact snapshot. Sync of consecutive source frames is
// still the caller's responsibility. A contested observation is admissible
// as a leaf, but must not issue commands.
export function observationIssue(f){
 if(!f?.ok||f.tier!=='contact'||f.phase!==1||!Buffer.isBuffer(f.head)||
    f.head.length<39192-2064||f.players?.length!==22||!Number.isSafeInteger(f.tick))return 'contact-frame'
 if(!Number.isInteger(f.selected)||!f.players[f.selected]?.active||!f.players[0]?.active||!f.players[11]?.active||
    ![1,-1].includes(f.sign?.[0])||f.sign[1]!==-f.sign[0])return 'teams'
 if(f.ground?.length!==2||!f.ground.every(x=>Number.isInteger(x)&&x>0&&x<=8192)||
    f.ball?.length!==10||!f.ball.every(Number.isSafeInteger)||f.ball[9]<0)return 'physics'
 if(!Array.isArray(f.owners)||new Set(f.owners).size!==f.owners.length||
    f.owners.some(id=>!Number.isInteger(id)||!f.players[id]?.active))return 'owners'
 const calibration=f.head.readInt32LE(216)
 if(calibration&&[192,204].some(offset=>f.head[offset]===167)&&
    (f.head[192]!==167||f.head[204]!==167||calibration>=f.head.readInt32LE(220)))return 'height-calibration'
 const queues=readQueues(f)
 if(Object.values(queues).some(q=>q.power>MAX_POWER||q.left>BUFFER_TICKS||
    (q.held||q.left)&&q.power>0&&(q.aim< -1||q.aim>=16384)))return 'input-queue'
 for(const [i,p] of f.players.entries()){
  if(!p||p.id!==i||p.slot!==i%11||p.team!==Math.floor(i/11))return 'roster'
  if(!p.active)continue
  if(p.has!==f.owners.includes(i))return 'owners'
  if(!Buffer.isBuffer(p.u)||p.u.length<512||!p.u.readUInt16LE(120)||
     !Buffer.isBuffer(p.raw)||p.raw.length<12||typeof p.c!=='function'||
     typeof p.w!=='function'||typeof p.s!=='function')return 'player-record'
  if(f.enabled!==false&&(!Number.isInteger(p.D)||p.D<0||p.D>18))return 'order-history'
 }
 return null
}

export function settings(config={}){
 const cfg={...defaults,...config}
 for(const key of Object.keys(defaults)){
  if(key==='maxWorldTicks'&&cfg[key]===null)continue
  if(key==='riskBudget'){
   if(!Number.isFinite(cfg[key])||cfg[key]<0||cfg[key]>2)throw RangeError(key)
  }else if(!Number.isSafeInteger(cfg[key])||cfg[key]<(key==='assist'||key==='uncertaintyTicks'?0:1))
   throw RangeError(key)
 }
 if(cfg.assist>2||cfg.lookahead>=LAST_TICK||cfg.inputDelay>LAST_TICK||
    cfg.uncertaintyTicks>LAST_TICK)throw RangeError('prediction settings')
 return Object.freeze(cfg)
}
export function initialState(f,config={}){
 if(observationIssue(f))return null
 const cfg=settings(config)
 const g=build(f),team=g.us,owner=f.owners.length===1?f.owners[0]:null
 const shapes=new Map(g.people.map(a=>[a.id,{r:a.r,drift:a.drift,v:a.v,valid:a.valid}]))
 const players=f.players.map(p=>{
  if(!p.active)return {id:p.id,team:p.team,slot:p.slot,active:false}
  const {w,c,s,u,...current}=p
  const k=c(0x961),group=groups[p.anim]
  const locked=k>0&&k<=55&&['CONTROL','KICK','GKSAVE','TACKLE'].includes(group)
  const D=f.enabled===false?0:clamp(p.D,0,18)
  return {...current,raw:Buffer.from(p.raw),anchor:p.point.slice(),has:p.id===owner,u:Buffer.from(u.subarray(0,128)),
   orders:Array.from({length:D},(_,i)=>order(p,D-i-1)),latency:D,
   role:'observed',plan:[...p.goal,p.target],observedTask:p.task,marker:null,
   supportTask:[1,2].includes(p.task)?p.task:0,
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
  ball:f.ball.slice(),owner,carrierOrigin:owner==null?null:pair(players[owner]),
  queues:readQueues(f),possession:null,flight:null,
  controlReady:f.mask===f.touch&&(owner==null||f.players[owner].team!==team||owner===f.selected),
  terminal:false,history:[],corridor:[],contactEvent:null,touch:null,
  uncertaintyTicks:cfg.uncertaintyTicks,assist:cfg.assist,
  inputDelay:cfg.inputDelay,lookahead:cfg.lookahead,
  contested:f.owners.length>1?f.owners.slice():[],handoff:null,
  lines:[0,1].map(i=>({line:f.head.readInt32LE(8+4*i),future:f.head.readInt32LE(16+4*i)})),
  observedPass:f.bp?.map(b=>({...b})),
  support:f.head.readInt32LE(25776)===9?{source:'gesture',slot:f.head.readInt8(25852),since:f.tick}:null,
  roles:[],shape:'track',halfLife:cfg.halfLife,config:cfg}
 state.possession=state.contested.length?'contested':side(state,owner)
 if(state.contested.length)state.controlReady=false
 state.blocked=state.contested.length?'multiple-owners':f.mask!==f.touch?'input-sync':
  !state.controlReady?'selection-pending':null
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
  ball:s.ball.slice(),queues:{...s.queues},corridor:s.corridor.slice(),
  touch:s.touch?{...s.touch,incoming:s.touch.incoming?.slice(),target:s.touch.target?.slice()}:null}
}
export function ownerOf(s,id){
 if(id!==s.owner){
  s.support=null;s.drive=null
  if(id!=null&&s.players[id].team!==s.team)s.shape='track'
  // A carrier's previous task point is not the start of a dribble.
  s.carrierOrigin=id==null?null:pair(s.players[id])
  if(id!=null)for(const p of s.players)if(p.active)p.anchor=pair(p)
 }
 s.owner=id;s.possession=side(s,id);s.contested=[]
 for(const p of s.players)if(p.active)p.has=p.id===id
 if(id==null)s.touch=null
 if(id!=null)s.flight=null
}

// Stateful equivalent of route(), retaining residual velocity, body rotation,
// smooth turn and the unconsumed order suffix across action boundaries.
function move(p,override,publish=true){
 // U+808=0 rewrites the delayed suffix too. Under a direct joystick
 // hypothesis it must not resurrect a pre-switch order on handoff.
 if(override)p.orders.fill(override)
 p.orders.push(override??p.plan)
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
 if(p.eta>0&&p.eta<LAST_TICK)p.eta--
 // Neither speed nor the 15-tick display projection feeds the integrator.
 // Compute them only at observable endpoints of private rollouts.
 if(publish){
  p.speed=T(Math.hypot(p.vx,p.vy))
  p.pred=project(p,REVIEW)
 }
}
export function forecastPose(p,t,immediate=false){
 const q={...p,orders:p.orders.slice()}
 for(let j=0;j<t;j++)move(q,immediate?q.plan:null,j+1===t)
 return q
}

// One lazy trajectory per actor per decision node, never shared with a child.
export function projectedXY(p){
 const q={...p,orders:p.orders.slice()},points=[xy(p)]
 return t=>{
  while(points.length<=t){move(q,null,false);points.push(xy(q))}
  return points[t]
 }
}

export function advancePlayers(s,override){
 // Only present on a private simulation clone. This counts full team
 // updates in the event loop AND the incremental contact-time probes.
 if(s.meter){
  if(s.meter.tickLimit!=null&&s.meter.worldTicks>=s.meter.tickLimit)throw s.meter.stop
  s.meter.worldTicks++
 }
 // Retain the latest issued target until an event assigns another task.
 // Otherwise forecastPose at a carry boundary can revert to a plan that
 // predates the joystick update as soon as the delayed suffix ends.
 if(override)s.players[s.selected].plan=override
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
  // Use a read assignment only for this original free ball. A subsequent
  // kick has no observed Bpass record even if it targets the same slot.
  const bp=!s.time&&s.observedPass?.[p.team]
  const assigned=bp?.on&&p.task===4&&p.slot===bp.slot&&bp.n>0&&bp.n<path.n
  const order=assigned?taskOrder(p,4,p.point,{...bp,ballAtN:path.ball[bp.n]}):null
  ranks.push({id:p.id,k:a.k,point:path.ball[a.k].slice(0,3),locked:!!a.lock,
   redirect:early?.k??null,retained:kept?.k??null,order})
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
 // The requested magnitude cannot affect XY during an outstanding pose
 // or before old orders have drained. The original tie break is zero.
 const prefix=Math.max(p.delay,immediate?0:p.orders.length)
 if(k<=prefix)return 0
 const base={...p,orders:p.orders.slice()}
 for(let t=0;t<prefix;t++)move(base,null,false)
 let best=Infinity,run=0,lo=0,hi=16384
 function evaluate(target){
  const plan=[...goal,target]
  const q={...base,orders:base.orders.slice().fill(plan),plan}
  for(let t=prefix;t<k;t++)move(q,null,false)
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

function etaAt(s,p,goal){
 const a={...s.shapes.get(p.id),base:[p.delay,...pos(p.end),...pos(p.vel)]}
 return reach(a,...pos(goal))
}
const eligible=(s,p)=>p.active&&p.slot&&!p.lock&&s.shapes.get(p.id).valid
const bounded=([x,y])=>[clamp(T(x),1-38*Q,38*Q-1),clamp(T(y),1-57*Q,57*Q-1)]

// At t=0 the two values are observed. Subsequently the second deepest
// defender and its projection are a proxy, not a recovered team AI update.
function lineContext(s,team){
 const sign=s.signs[team]
 if(!s.time)return {sign,...s.lines[team]}
 const rivals=s.players.filter(p=>p.active&&p.team!==team)
 const line=fn=>rivals.map(fn).sort((a,b)=>sign*(b-a))[1]??sign*57*Q
 return {sign,line:line(p=>p.y),future:line(p=>p.pred[1])}
}

function supportRuns(s,carrier,team){
 const ctx=lineContext(s,team),sign=ctx.sign
 const teammates=s.players.filter(p=>p.team===team&&eligible(s,p)&&!p.has&&p.id!==s.selected)
 const delta=[carrier.x-s.carrierOrigin[0],carrier.y-s.carrierOrigin[1]]
 for(const p of teammates){
  // Bound the translation by the distance that can be covered during
  // lineGoal's 16-tick extrapolation interval. Keep the formation anchor.
  const r=speed(p,8192)*16,k=Math.min(1,r/(D2(...delta)||1))
  const task=p.supportTask,run=task===2
  const point=bounded([p.anchor[0]+k*delta[0],p.anchor[1]+k*delta[1]])
  if(run)point[1]=sign*Math.min(57*Q-1,Math.max(sign*point[1],sign*p.y+r))
  const goal=lineGoal(p,point,{...ctx,offset:p.latency,projectedY:p.pred[1]}).goal
  // Apply only the unconditional part of 7c55d8. The caller argument and
  // e49ca0 are not observed, so larger requests may still be capped in DLS.
  const level=request(p,point,task)
  if(task===1&&D2(point[0]-p.x,point[1]-p.y)<5*Q)p.supportTask=0
  assign(p,run?'run':'support',bounded(goal),p.supportTask,
   !run&&level>=5931&&level<7709?5930:level)
  p.point=point
  p.marker=null
 }
}

export function pressureOrder(s,carrier){
 const lead=pair(forecastPose(carrier,REVIEW))
 return s.players.filter(p=>eligible(s,p)&&p.team!==carrier.team)
  .map(p=>({id:p.id,eta:etaAt(s,p,lead)}))
  .sort((a,b)=>a.eta-b.eta||a.id-b.id)
}

// Maximum-cardinality timely coverage. Augmenting paths can free a marker
// with a unique alternative instead of assigning the nearest twice. Earlier
// threats retain priority when there are too few available defenders.
function mark(s,carrier,defenders){
 const sign=s.signs[carrier.team],goal=[0,sign*57*Q]
 const threats=[]
 for(const p of s.players){
  if(p.team!==carrier.team||p.has||!eligible(s,p))continue
  const future=forecastPose(p,REVIEW),at=pair(future)
  const dx=goal[0]-at[0],dy=goal[1]-at[1],d=D2(dx,dy)||1
  const k=Math.min(1,16384/d)
  const cover=bounded([at[0]+dx*k,at[1]+dy*k])
  // Earliest ideal flat delivery at the top B speed. A screening
  // deadline, not a guarantee of which teammate will receive a pass.
  const deadline=REVIEW+Math.ceil(D2(carrier.x-at[0],carrier.y-at[1])/16020)
  const edges=defenders.map(q=>({p:q,t:etaAt(s,q,cover)}))
   .filter(e=>e.t<=deadline)
   .sort((a,b)=>a.t-b.t||Number(b.p.marker===p.id)-Number(a.p.marker===p.id)||a.p.id-b.p.id)
  threats.push({id:p.id,cover,edges,d,deadline})
 }
 threats.sort((a,b)=>a.d-b.d||a.deadline-b.deadline||a.id-b.id)
 const matches=new Map()
 function insert(threat,visited){
  for(const {p} of threat.edges){
   if(visited.has(p.id))continue
   visited.add(p.id)
   const old=matches.get(p.id)
   if(!old||insert(old,visited)){matches.set(p.id,threat);return true}
  }
  return false
 }
 for(const t of threats)insert(t,new Set())
 for(const [id,t] of matches){
  const p=s.players[id]
  assign(p,'mark',t.cover,3,request(p,t.cover,3))
  p.marker=t.id
 }
 return matches
}

function defendShape(s,carrier){
 const team=1-carrier.team
 const available=s.players.filter(p=>p.team===team&&eligible(s,p)&&p.id!==s.selected)
 const reported=s.support&&team===s.team&&s.tick>=s.support.since?
  available.find(p=>p.slot===s.support.slot):null
 const lead=pressureOrder(s,carrier).find(x=>x.id!==s.selected)
 // A selected defender is controlled by the proposed action. Calling a
 // helper removes him from the matching, even if he previously marked a runner.
 const presser=reported??(s.shape==='track'&&carrier.team===s.team?s.players[lead?.id]:null)
 if(presser){
  const goal=bounded(pair(forecastPose(carrier,presser.latency)))
  assign(presser,reported?'helper':'pressure',goal,3,request(presser,goal,3))
  presser.marker=carrier.id
 }
 const rest=available.filter(p=>p!==presser)
 const matches=s.shape==='track'?mark(s,carrier,rest):new Map()
 for(const p of rest)if(!matches.has(p.id)){
  const goal=bounded(p.anchor)
  assign(p,'screen',goal,0,request(p,goal,0))
  p.marker=null
 }
}

export function react(s,ranks=[]){
 const old=s.players.map(p=>[p.role,p.marker,p.task])
 const carrier=s.players[s.owner]
 for(const p of s.players){
  if(!p.active||p.lock)continue
  if(p.id===s.selected&&!p.has&&carrier){
   assign(p,'controlled',p.goal,p.task,p.target)
   p.marker=null
  }else if(p.has){
   const goal=s.drive??[0,57*Q*s.signs[p.team]]
   assign(p,'carrier',goal,0,8192)
   p.marker=null
  }
 }
 if(carrier){
  supportRuns(s,carrier,carrier.team)
  defendShape(s,carrier)
 }else{
  for(const team of [0,1]){
   const available=ranks.filter(r=>s.players[r.id].team===team&&
    !s.players[r.id].lock&&!s.flight?.offside.includes(r.id))
   const candidate=available.find(r=>r.order)??available[0]
   for(const p of s.players){
    if(!p.active||p.team!==team||p.lock)continue
    if(candidate?.id===p.id){
     p.eta=candidate.k
     const goal=candidate.order?.goal??candidate.point.slice(0,2)
     const k=clamp(candidate.order?.solverTicks??candidate.k,1,LAST_TICK)
     const run=meet(p,goal,k,!!candidate.order||p.id===s.selected)
     assign(p,'intercept',goal,4,candidate.order?Math.max(5930,run):run)
     if(candidate.order)p.orders.fill(p.plan)
     p.marker=null
    }else if(['carrier','intercept','helper','pressure'].includes(p.role)||p.task===4){
     p.eta=LAST_TICK
     assign(p,'recover',p.anchor,0,request(p,p.anchor,0))
     p.marker=null
    }
   }
  }
 }
 const changes=s.players.filter(p=>p.active&&
  (old[p.id][0]!==p.role||old[p.id][1]!==p.marker||old[p.id][2]!==p.task))
  .map(p=>({id:p.id,role:p.role,mark:p.marker,task:p.task}))
 if(changes.length)s.roles=[...s.roles,{tick:s.tick,changes}]
}

