// Offline build 167. The root adapter is the only reader of a decoded frame.
// Policies are conditional on observing their child event and selected player.
import {Q,step} from '../engine/index.mjs'
import {initialState,view,race,pos,projectedXY,pressureOrder,units,fork,react,refresh} from './forward-state-14.mjs'
import {keyOf,activeKeys,loftProposal} from './forward-kick-14.mjs'
import {simulateResponse} from './forward-events-14.mjs'
import {inside,angle,dist,reach,xy,canAt,point} from './space.mjs'
import {pressure} from '../engine/core/scratch/DLS27-reactions-167/pressure.mjs'
import {windowAt,threat} from './territory.mjs'
import {strength} from './passing.mjs'
import {controlMarginBounds} from '../research/decision-model-13.mjs'
import {liftB,passRow,shotParams,shotBall,correct,free} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import {command} from '../engine/core/scratch/DLS27-contact-167/model.mjs'

export {initialState}
function project(v,p,time){
 const paths=v.paths??=new Map()
 if(!paths.has(p.id))paths.set(p.id,projectedXY(p))
 return paths.get(p.id)(Math.min(390,Math.max(0,Math.round(time))))
}
const rows=18,cols=27
const eta=(a,at,keep)=>reach(a,at[0],at[1],keep)
// Move screens on the same clock as the outlet. Do not use territory.forecast's
// 45-tick clamp to represent an arbitrary future release.
function screens(v,time){
 if(!time)return v
 const cache=v.screens??=new Map()
 const t=Math.min(Math.round(time),390)
 if(!cache.has(t)){
  const future=a=>({id:a.id,p:a.p,slot:a.slot,xy:project(v,a.p,t)})
  cache.set(t,{sign:v.sign,friends:v.friends.map(future),foes:v.foes.map(future)})
 }
 return cache.get(t)
}
const destination=(at,deg,d)=>[at[0]-d*Math.sin(deg*Math.PI/180),at[1]+d*Math.cos(deg*Math.PI/180)]

// Envelope of early redirection and retention of delayed orders. A team can
// contest an arrival even if both sides reach the cell before the ball.
function cell(s,v,at,time=0,height=0,exclude=null){
 const teams=[{earliest:391,latest:391},{earliest:391,latest:391}]
 for(const a of s.actors){
  if(!a.valid||a.id===exclude||height>Math.max(a.h,4119/Q))continue
  let early=eta(a,at,false),late=eta(a,at,true)
  if(a.scheduled>0&&dist(a.contact,at)<=.5){
   early=Math.min(early,a.scheduled)
  }
  const team=teams[+!a.own]
  const e=Math.min(early,late),l=Math.max(early,late)
  if(e<team.earliest){team.earliest=e;team.id=a.id}
  team.latest=Math.min(team.latest,l+s.uncertaintyTicks)
 }
 for(const t of teams){
  t.earliest=Math.max(time,t.earliest)
  t.latest=Math.max(time,t.latest)
 }
 const [own,foe]=teams,margin=controlMarginBounds(own,foe)
 const projected=screens(v,time)
 const attack=threat(projected,at),counter=threat(projected,at,0,false)
 return {x:at[0],y:at[1],time,height,own,foe,...margin,attack,counter}
}

export function fieldFor(s,corridor=[]){
 const {preview,v}=projection(s),values=[]
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const at=[(j+.5)*76/rows-38,((i+.5)*114/cols-57)*s.sign]
  let nearest=null,d=Infinity
  for(const c of corridor){
   const gap=dist(at,c.at)
   if(gap<d){d=gap;nearest=c}
  }
  values.push(cell(preview,v,at,nearest?.time??0,nearest?.height??0))
 }
 return {rows,cols,values,guaranteedCount:values.filter(c=>c.lower>0).length,
  contestedCount:values.filter(c=>c.lower<=0&&c.upper>=0).length}
}

// Proposal screening only. The real kick, clip and flight are simulated
// after shortlisting. Coordinates and clocks of both ends belong to this node.
function delivery(s,v,from,own,a,oncoming,air){
 const sign=own?s.sign:-s.sign
 const start=from
 let at=a.xy,opening,flight,n,profile
 for(let k=0;k<2;k++){
  const d=dist(from,at)
  if(air){
   profile=loftProposal(d,s.ground)
   n=profile.n;flight=profile.ticks
  }else{
   n=strength(d,s.ground)
   profile=passRow(liftB(n),s.ground)
   flight=profile.y.findIndex(y=>y>=d*Q)+1
  }
  if(!flight||flight>s.lookahead)return null
  opening=oncoming?.k??(own?n+s.inputDelay:Math.max(1,s.players[s.owner].latency,s.players[s.owner].delay))+15
  if(opening+flight>390)return null
  if(!oncoming){
   const carrier=s.players[s.owner],future=project(v,carrier,opening)
   from=[start[0]+future[0]-carrier.x/Q,start[1]+future[1]-carrier.y/Q]
  }
  at=project(v,a.p,opening+flight)
 }
 if(!inside(at)||!inside(from))return null
 const t=opening+flight,feet=project(v,a.p,opening)
 const opponents=own?v.foes:v.friends
 const defenders=opponents.filter(q=>q.valid)
 const line=opponents.map(q=>sign*project(v,q.p,opening)[1]).sort((a,b)=>b-a)[1]??57
 const offside=feet[1]*sign>Math.max(0,line,sign*from[1])
 const c=cell(s,v,at,t,air?profile.height:4119/Q,s.owner??s.selected)
 const foe=own?c.foe:c.own
 const ready=Math.max(t,Math.max(eta(a,at,true),eta(a,at,false))+s.uncertaintyTicks)
 const edge=foe.earliest-ready
 // A defender below a loft does not close the lane. Check the run to a
 // moving point tick by tick. Retained and redirected orders stay separate.
 let risk=null,blocked=null,cut=null,pressureAt=null
 // Do not credit a clean outlet when the projected carrier can be reached
 // before release. For a queued touch the approach belongs to the free ball.
 if(!oncoming){
  const p=s.players[s.owner]
  const memo=v.pressure??={until:0,first:null}
  for(let j=memo.until+1;j<=opening&&!memo.first;j++){
   const point=project(v,p,j)
   const rival=defenders.find(q=>canAt(q,...point,j,false)||canAt(q,...point,j,true))
   memo.until=j
   if(rival)memo.first={id:rival.id,at:point,t:j}
  }
  if(memo.first?.t<=opening)pressureAt=memo.first
 }
 const d=dist(from,at)
 if(d===0)return null
 const through=[]
 for(let j=1;j<flight;j++){
  const [length,z]=air?profile.samples[j-1]:[profile.y[j-1]/Q,4119/Q]
  const here=point(from,at,Math.min(length,d)),due=opening+j
  if(!blocked)for(const q of defenders){
   if(z>q.h)continue
   const direct=canAt(q,...here,due,false),kept=canAt(q,...here,due,true)
   if(!direct&&!kept)continue
   const event={id:q.id,at:here,t:due}
   risk??=event
   if(direct&&kept){blocked=event;break}
  }
  if(!own&&!cut&&z<=v.me.h&&canAt(v.me,...here,due,false)&&canAt(v.me,...here,due,true))cut={at:here,t:due}
  if(blocked&&(own||cut))break
 }
 for(const q of defenders){
  const start=project(v,q.p,opening),end=project(v,q.p,t)
  if(q.slot&&sign*(start[1]-from[1])>0&&sign*(at[1]-end[1])>0&&
     !canAt(q,...at,t,false)&&!canAt(q,...at,t,true))through.push(q.id)
 }
 const value=(own?c.attack:c.counter)*2**(-t/s.halfLife)
 const open=edge>0&&!pressureAt&&!risk&&!offside&&ready===t&&
  (!air||profile.height<=a.h)&&canAt(a,...at,t,true)&&canAt(a,...at,t,false)
 return {id:a.id,target:at,origin:from,n,deg:angle(from,at),time:t,opening,edge,offside,open,
  key:air?'C':'B',value,through,risk,blocked,cut,pressureAt}
}

function outlets(s,v,from,own,oncoming){
 const list=[]
 for(const a of own?v.friends:v.foes){
  if(!a.valid||!a.slot||a.id===(s.owner??s.selected)||a.p.lock)continue
  for(const air of [false,true]){
   const offer=delivery(s,v,from,own,a,oncoming,air)
   if(offer)list.push(offer)
  }
 }
 return list.sort((a,b)=>Number(a.offside)-Number(b.offside)||Number(b.open)-Number(a.open)||
  Number(!!a.blocked)-Number(!!b.blocked)||b.value-a.value||b.edge-a.edge)
}

function projection(s){
 // All potential responses start from the same observation. A private
 // projection supplies nominal new orders without modifying that observation.
 const active=!s.terminal&&s.controlReady
 const preview=active?fork(s):s,at=pos(s.ball),ranks=s.owner==null&&!s.terminal?race(s):[]
 if(active){react(preview,ranks);refresh(preview)}
 const v=view(preview)
 return {preview,v,at,ranks}
}
function analysis(s){
 const {preview,v,at,ranks}=projection(s)
 const candidate=ranks.find(r=>r.id===s.selected)
 const from=candidate?pos(candidate.point):at
 const own=s.possession!=='opponent'
 const exits=s.terminal||!s.controlReady||s.owner==null&&!candidate?[]:outlets(preview,v,from,own,candidate)
 return {v,at,from,exits,ranks,candidate,ball:cell(preview,v,at,0,s.ball[2]/Q)}
}

// Signed visible goal aperture. Possession under pressure has a second
// possible successor, the opponent's opportunity after a turnover. No
// estimated frequency is attached to the endpoints.
export function stateValue(s,field=analysis(s)){
 if(s.goal)return {lower:s.goal,upper:s.goal}
 const a=field.ball?field:analysis(s)
 const {ball,exits}=a
 if(s.event==='out'||s.event==='offside')return {lower:0,upper:0}
 if(['unresolved-kick','no-compatible-clip','opponent-clip-unknown'].includes(s.event))
  return {lower:-ball.counter,upper:ball.attack}
 if(s.owner==null){
  const first=a.ranks.find(r=>!s.flight?.offside.includes(r.id))
  if(!first)return {lower:-ball.counter,upper:ball.attack}
  const c=cell(s,a.v,pos(first.point),first.k,first.point[2]/Q,s.flight?.source)
  const discount=2**(-first.k/s.halfLife)
  // An uncontested first approach still admits a missed touch.
  return {lower:c.lower>0?0:-discount*c.counter,upper:c.upper<0?0:discount*c.attack}
 }
 const ours=s.possession==='ours',direct=ours?ball.attack:ball.counter
 const opportunity=Math.max(direct,...exits.filter(x=>x.open).map(x=>x.value))
 const margin=ours?ball.lower:-ball.upper
 // The observed delay is still owed. Use an opportunity only when the
 // carrier has time to initiate it. A positive one-tick lead is insufficient.
 const delay=s.players[s.owner].delay
 const downside=margin>delay?direct:-(ours?ball.counter:ball.attack)
 return ours?{lower:downside,upper:opportunity}:{lower:-opportunity,upper:-downside}
}

// Invert the unopposed nominal shot to propose powers. The real evaluation
// uses the release pose, assisted aim, clip, screens, keeper and ball spin.
function shots(s,ctx,own=true){
 const {from,v}=ctx,sign=own?s.sign:-s.sign,p=s.players[own?s.selected:s.owner]
 const O=from.map(x=>Math.round(x*Q)).concat(ctx.candidate?.point[2]??s.ball[2])
 if(Math.hypot(Math.max(0,Math.abs(from[0])-4),57-sign*from[1])>=40)return []
 const future=screens(v,ctx.candidate?.k??0)
 const g=(own?future.foes:future.friends).find(a=>!a.slot),window=windowAt(future,from,0,own)
 if(!g)return []
 const choices=[]
 for(const x of new Set([window.aim,g.xy[0]>0?-3:3,g.xy[0]>0?3:-3])){
  const target=[x,57*sign],deg=angle(from,target),a=command(deg)
  const theta=correct(p,O,a,g.xy.map(u=>Math.round(u*Q)),sign).angle
  let best=null
  for(let n=1;n<=30;n++){
   const b=shotBall(O,p,theta,shotParams(p,n,true),{size:p.u.readUInt16LE(120)})
   const line=free(b,s.ground)
   if(!line.gate||line.c[1]*sign<=0)continue
   const t=(own?n:0)+(line.h??180)
   if(!best||t<best.t)best={t,n}
  }
  if(best)choices.push({family:'shot',target,deg,n:best.n,key:'A',time:best.t})
 }
 return choices
}

function defensiveOptions(s,ctx){
 const {v,exits}=ctx,actor=s.selected,carrier=s.players[s.owner]
 const ranking=pressureOrder(s,carrier)
 const h=Math.min(30,Math.max(1,ranking.find(q=>q.id===actor)?.eta??15))
 const at=v.me.xy,lead=project(v,carrier,h)
 const goal=[0,-s.sign*57*Q]
 // Slot 13 supplies the recovered 4005*H displacement. The anchor and
 // horizon are scenario inputs because the pressure controller is not read.
 const shield=pos(pressure(13,{anchor:units(lead),goal,h,self:units(at)}).point)
 const actions=[]
 function add(family,target,arrive,reason,marker,support=false){
  if(!inside(target))return
  actions.push({actor,family,target,deg:angle(at,target),duration:30,arrive,
   reason,marker,support,supportDelay:13})
 }
 add('cover',shield,h,'goal-side',carrier.id)
 add('press',lead,h,'close',carrier.id)
 const helper=ranking.find(q=>q.id!==actor)
 if(helper&&v.me.slot)add('cover',shield,h,'cover-with-helper',carrier.id,true)
 for(const e of exits.filter(e=>!e.offside)){
  const target=e.cut?.at??e.target,arrive=Math.min(30,e.cut?.t??e.time)
  add('cover',target,arrive,e.cut?'cut-lane':'mark-run',e.id)
  if(helper&&v.me.slot)add('cover',target,arrive,'cover-with-helper',e.id,true)
 }
 return actions
}

// One exogenous menu per decision node. The defender has no authority to
// choose the opposition's key, receiver, marking policy or helper outcome.
function scenarios(s,ctx){
 if(s.possession==='ours')return [{id:'track',shape:'track'},{id:'screen',shape:'screen'}]
 if(s.possession!=='opponent'||s.players[s.owner].lock||s.players[s.selected].lock)return [{id:'observed'}]
 const intents=[{family:'drive',target:[0,-57*s.sign]}]
 const shot=shots(s,ctx,false)[0]
 if(shot)intents.push(shot)
 const offers=ctx.exits.filter(e=>!e.offside)
 for(const key of ['B','C']){
  const e=offers.find(q=>q.key===key)
  if(e)intents.push({family:key==='B'?'pass':'loft',key,n:e.n,deg:e.deg,target:e.target,receiver:e.id})
 }
 const split=offers.filter(e=>e.through.length).sort((a,b)=>b.through.length-a.through.length)[0]
 if(split&&!intents.some(q=>q.receiver===split.id&&q.key===split.key))
  intents.push({family:'break',key:split.key,n:split.n,deg:split.deg,target:split.target,receiver:split.id})
 const helper=pressureOrder(s,s.players[s.owner]).find(q=>q.id!==s.selected)
 return intents.map(intent=>({id:intent.family,intent,helper:helper?.id}))
}

export function transitionAction(state,action,menu=scenarios(state,analysis(state))){
 return menu.flatMap(response=>{
  const run=(r,conditions)=>simulateResponse(state,action,r).map(b=>({...b,conditions}))
  if(state.support||response.helper==null)return run(response,[response.id])
  // Compare actions under the same latent availability. Without a gesture
  // both conditions share one simulation and one continuation policy.
  const yes=response.id+'/available',no=response.id+'/unavailable'
  if(!action.support)return run(response,[yes,no])
  return [...run(response,[yes]),...run({...response,helper:null},[no])]
 })
}

export function generateActions(s,config={},ctx=analysis(s)){
 if(!s.controlReady||s.terminal)return []
 const actor=s.selected,p=s.players[actor],at=xy(p),{from,exits,candidate}=ctx
 const wait=duration=>[{actor,family:'wait',duration}]
 const active=s.possession==='opponent'?[]:activeKeys(s)
 if(p.lock&&!(p.lock.group==='CONTROL'&&p.has&&p.lock.kind===2))return wait(p.lock.due-s.tick)
 if(active.length>1)return wait(1)
 if(active.length){
  const key=active[0],q=s.queues[key]
  if(q.aim<0||!q.power)return wait(1)
  const deg=q.aim*360/16384-180
  const queued={actor,family:'queued',key,deg,n:q.power,buffered:!!q.left,
   charging:!q.left,prefix:q.power}
  // If a CONTROL event occurred mid-charge, preserve the previous command
  // alongside immediate release. Neither restarts a down edge.
  const prior=s.history.at(-1)?.action
  if(!q.left&&prior?.actor===actor&&prior.key===key&&prior.n>q.power)
   return [{...queued,n:prior.n},queued]
  return [queued]
 }
 if(s.possession==='opponent')return defensiveOptions(s,ctx)
 if(s.owner!=null&&s.owner!==actor)return []
 const freeBall=s.owner==null
 const groups=[[],[],[],[]]
 function add(i,item){
  const key=keyOf[item.family]
  if(key&&freeBall&&(!candidate||candidate.k<item.n+s.inputDelay+1||
     candidate.k>=item.n+s.inputDelay+105))return
  groups[i].push({...item,actor,key})
 }
 if(freeBall){
  const target=candidate?from:pos(step(s.ball,s.ground))
  add(0,{family:'intercept',target,deg:angle(at,target),arrive:candidate?.k})
  const rival=ctx.ranks.find(r=>s.players[r.id].team!==s.team)
  if(rival){
   const receive=pos(rival.point)
   const screen=point(receive,[0,-57*s.sign],Math.min(dist(receive,[0,-57*s.sign]),ctx.v.me.v*p.latency))
   if(inside(screen))add(0,{family:'intercept',target:screen,arrive:rival.k,
    reason:'screen-reception',deg:angle(at,screen)})
   // The ordinary ETA suppresses fast balls. A body block is still
   // possible, but the event resolver must not award a controlled touch.
   let b=s.ball
   for(let j=1;j<rival.k;j++){
    b=step(b,s.ground)
    const cut=pos(b)
    if(!inside(cut))break
    if(b[2]>ctx.v.me.h*Q||!canAt(ctx.v.me,...cut,j,false))continue
    add(0,{family:'intercept',target:cut,arrive:j,reason:'cut-lane',deg:angle(at,cut)})
    break
   }
  }
 }else{
  const forward=angle(at,ctx.v.end),axis=p.angle*360/16384-180
  // Attack the space to either side of a closing marker. The movement
  // model will decide whether a turn actually opens a passing lane.
  const marker=pressureOrder(s,p)[0]
  if(marker){
   const q=s.players[marker.id],h=Math.max(1,Math.min(30,marker.eta))
   const approach=angle(at,project(ctx.v,q,h))
   for(const deg of [approach-90,approach+90]){
    const target=destination(at,deg,ctx.v.me.v*30)
    if(inside(target))add(0,{family:'carry',target,deg,duration:30,reason:'draw-marker'})
   }
  }
  for(const deg of new Set([forward,axis,forward-60,forward+60])){
   const target=destination(at,deg,ctx.v.me.v*30)
   if(inside(target))add(0,{family:'carry',target,deg,duration:30})
  }
 }
 if(!freeBall||candidate)for(const shot of shots(s,ctx))add(1,shot)
 for(const x of exits){
  add(x.key==='B'?2:3,{family:x.key==='B'?'groundPass':'loftPass',receiver:x.id,
   target:x.target,deg:x.deg,n:x.n,proposal:x})
 }
 const actions=[]
 for(let i=0;i<Math.max(...groups.map(g=>g.length));i++)
  for(const g of groups)if(g[i])actions.push(g[i])
 return actions
}

// The nominal route is just one response. Search every pre-contact flight
// sample for an alternative interception after redirection. It may widen the
// tactical interval but cannot grant a player possession in a simulated child.
function exposure(s,child,ctx,halfLife){
 const release=child.lastKick
 if(!release||release.tick<=s.tick)return null
 const own=s.players[release.actor].team===s.team
 const opponents=own?ctx.v.foes:ctx.v.friends
 for(const sample of child.corridor){
  const {time,at,height}=sample
  if(time+s.tick<=release.tick||time>390||!inside(at))continue
  for(const a of opponents){
   if(!a.valid||a.id===s.selected||height>a.h)continue
   const retained=canAt(a,...at,time,true),redirect=canAt(a,...at,time,false)
   if(!retained&&!redirect)continue
   const value=threat(screens(ctx.v,time),at,0,!own)*2**(-time/halfLife)
   return {id:a.id,at,time,height,retained,redirect,own,turnover:own?-value:value}
  }
 }
 return null
}

// Reserve a representative of each materially different tactical intent.
// Then take the Pareto front of the cheap delivery screen. No pruning
// certificate is inferred from the proposal metrics.
function shortlist(options){
 const ordered=[],seen=new Set()
 function add(a){
  if(!a)return
  const id=[a.family,a.key,a.n,command(a.deg??0),a.support,
   a.key?null:a.target?.map(x=>Math.round(x*Q)),a.arrive].join('/')
  if(seen.has(id))return
  seen.add(id);ordered.push(a)
 }
 for(const family of ['shot','intercept','carry','groundPass','loftPass','press','cover'])
  add(options.find(a=>a.family===family))
 for(const reason of ['cut-lane','cover-with-helper','mark-run','screen-reception'])
  add(options.find(a=>a.reason===reason))
 add(options.find(a=>a.family==='carry'&&!a.reason))
 const passes=options.filter(a=>a.proposal&&!a.proposal.offside)
 const depth=a=>a.proposal.through.length
 add(passes.filter(a=>depth(a)).sort((a,b)=>depth(b)-depth(a))[0])
 add(passes.filter(a=>a.proposal.open).sort((a,b)=>b.proposal.value-a.proposal.value)[0])
 // Drawing the first marker to the left or the right can release different
 // runners. Do not spend all residual slots on variations of one outlet.
 for(const a of options.filter(a=>a.reason==='draw-marker'))add(a)
 const dominates=(a,b)=>{
  const x=a.proposal,y=b.proposal
  const diff=[x.value-y.value,x.edge-y.edge,depth(a)-depth(b),y.time-x.time,
   Number(!!y.blocked)-Number(!!x.blocked),Number(x.open)-Number(y.open),
   Number(!!y.pressureAt)-Number(!!x.pressureAt)]
  return diff.every(d=>d>=0)&&diff.some(d=>d>0)
 }
 for(const p of passes)if(!passes.some(a=>dominates(a,p)))add(p)
 for(const a of options)add(a)
 return ordered
}

function backup(item,cfg){
 const bands=new Map()
 for(const b of item.branches){
  const gamma=2**(-b.response.duration/cfg.halfLife)
  const value={lower:gamma*b.child.value.lower,upper:gamma*b.child.value.upper}
  if(b.alternative?.own)value.lower=Math.min(value.lower,b.alternative.turnover)
  else if(b.alternative)value.upper=Math.max(value.upper,b.alternative.turnover)
  b.value=value
  for(const scenario of b.conditions){
   const prior=bands.get(scenario)??{lower:Infinity,upper:-Infinity}
   bands.set(scenario,{lower:Math.min(prior.lower,value.lower),upper:Math.max(prior.upper,value.upper)})
  }
 }
 item.bands=Object.fromEntries(bands)
 item.value={lower:Math.min(...Array.from(bands.values(),v=>v.lower)),
  upper:Math.max(...Array.from(bands.values(),v=>v.upper))}
}

// Common opponent intentions are paired across our choices. Uncontrolled
// outcomes inside each cell remain an interval, never a maximizing choice.
function rank(candidates,cfg){
 const floor=Math.max(...candidates.map(a=>a.value.lower))
 for(const a of candidates){
  a.tailCost=floor-a.value.lower
  a.admissible=a.tailCost<=cfg.riskBudget
  a.regret=0;a.binding=null
 }
 for(const a of candidates)for(const b of candidates){
  if(a===b||!b.admissible)continue
  for(const [scenario,x] of Object.entries(a.bands)){
   const regret=b.bands[scenario].upper-x.lower
   if(regret>a.regret){a.regret=regret;a.binding=scenario}
  }
 }
 candidates.sort((a,b)=>Number(b.admissible)-Number(a.admissible)||a.regret-b.regret||
  b.value.upper-a.value.upper||b.value.lower-a.value.lower)
}

function frontier(s,budget){
 budget.nodes++
 if(s.goal||s.event==='offside'||s.event==='out')
  return {policy:{state:s,value:{lower:s.goal||0,upper:s.goal||0},action:null,branches:[],reason:s.event}}
 const ctx=analysis(s),value=stateValue(s,ctx)
 // Keep compact outlet summaries, not 22 time series per dormant leaf.
 delete ctx.v.paths
 delete ctx.v.screens
 return {ctx,policy:{state:s,value,action:null,branches:[],reason:'frontier'}}
}

// Charge complete scenario menus before descending. Do not truncate
// responses just because an earlier sibling consumed most of the quota.
function solve(node,cfg,depth,budget,quota){
 const {ctx,policy}=node,s=policy.state
 if(s.terminal||!s.controlReady||depth>=cfg.maxDepth||s.time>=cfg.horizon)return policy
 if(quota<(s.possession==='ours'?2:1))return {...policy,reason:'budget'}
 const menu=scenarios(s,ctx),options=shortlist(generateActions(s,cfg,ctx))
 const start=budget.used,candidates=[],omitted=[]
 const contexts=new Map()
 for(const action of options){
  const cost=menu.length+(action.support&&!s.support?menu.filter(m=>m.helper!=null).length:0)
  if(candidates.length>=cfg.maxCandidates||budget.used-start+cost>quota){
   omitted.push({family:action.family,receiver:action.receiver,reason:action.reason,deg:action.deg,
    n:action.n,cost,limit:candidates.length>=cfg.maxCandidates?'width':'budget'})
   continue
  }
  budget.used+=cost
  const outcomes=transitionAction(s,action,menu)
  if(!outcomes.length)continue
  const branches=outcomes.map(outcome=>{
   const f=frontier(outcome.state,budget)
   const alternative=exposure(s,outcome.state,ctx,cfg.halfLife)
   const b={...outcome,child:f.policy,alternative}
   contexts.set(b,f)
   return b
  })
  const candidate={action,branches}
  backup(candidate,cfg)
  candidates.push(candidate)
 }
 budget.omitted+=omitted.length
 if(!candidates.length)return {...policy,reason:omitted.length?'budget':'no-command',omitted}
 rank(candidates,cfg)
 // Refine the incumbent, the largest tactical upside and the remaining
 // options in regret order. Give equally ranked branches an equal initial
 // quota. An unexpanded response keeps its evaluated leaf interval.
 const upside=candidates.reduce((a,b)=>b.value.upper>a.value.upper?b:a)
 const order=[...new Set([candidates[0],upside,...candidates])]
 const refinable=b=>!b.state.terminal&&b.state.controlReady&&b.state.time<cfg.horizon
 const live=order.filter(a=>a.branches.some(refinable))
 if(depth+1<cfg.maxDepth)for(const [j,a] of live.entries()){
  const remaining=quota-(budget.used-start)
  const branches=a.branches.filter(refinable)
  // Share fairly while possible. If that split cannot even fund one
  // full menu per successor, prioritize the incumbent and upside in order
  // instead of always leaving usable work to the last ranked candidate.
  const minimum=b=>{
   const q=b.state
   if(q.possession==='ours')return 2
   if(q.possession!=='opponent'||q.players[q.owner].lock||q.players[q.selected].lock)return 1
   return 5 // upper bound on drive, shot, B, C and split for a plain cover
  }
  const reserve=branches.length*Math.max(...branches.map(minimum))
  const share=Math.min(remaining,Math.max(reserve,Math.floor(remaining/(live.length-j))))
  const perBranch=Math.floor(share/branches.length)
  if(perBranch<1)continue
  for(const b of branches)b.child=solve(contexts.get(b),cfg,depth+1,budget,perBranch)
  backup(a,cfg)
 }
 rank(candidates,cfg)
 return {state:s,...candidates[0],alternatives:candidates.map(({branches,...a})=>a),
  omitted,scenarios:menu,work:budget.used-start}
}

export function createDecisionContext(frame,config={}){
 if(!frame?.ok||frame.phase!==1||!frame.ground||frame.tier!=='contact'||
    !frame.players[frame.selected]?.active||!frame.players[0].active||!frame.players[11].active)return null
 const cfg={maxDepth:3,maxCandidates:8,maxTransitions:160,horizon:390,halfLife:390,lookahead:180,
  inputDelay:2,assist:2,uncertaintyTicks:0,riskBudget:2,...config}
 for(const key of ['maxDepth','maxCandidates','maxTransitions','horizon','halfLife','lookahead','inputDelay'])
  if(!Number.isInteger(cfg[key])||cfg[key]<1)throw RangeError(key)
 if(!Number.isFinite(cfg.riskBudget)||cfg.riskBudget<0||cfg.riskBudget>2)throw RangeError('riskBudget')
 if(cfg.lookahead>389||![0,1,2].includes(cfg.assist)||!Number.isInteger(cfg.uncertaintyTicks)||
    cfg.uncertaintyTicks<0)throw RangeError('prediction settings')
 return {state:initialState(frame,cfg),config:cfg}
}

export function forwardAction(frame,candidate,config={}){
 const ctx=createDecisionContext(frame,config)
 if(!ctx)return {stage:'unavailable',reason:'contact-frame'}
 const metrics=analysis(ctx.state)
 const actions=generateActions(ctx.state,ctx.config,metrics)
 const action=typeof candidate==='number'?actions[candidate]:actions.find(a=>
  a.family===candidate?.family&&!!candidate.support===!!a.support&&(candidate.n==null||candidate.n===a.n)&&
  (candidate.deg==null||candidate.deg===a.deg)&&(candidate.receiver==null||candidate.receiver===a.receiver)&&
  (!candidate.target||a.target&&dist(a.target,candidate.target)===0))
 if(!action)return {stage:'unavailable',reason:'candidate'}
 const menu=scenarios(ctx.state,metrics)
 const branches=transitionAction(ctx.state,action,menu).map(x=>({
  ...x,alternative:exposure(ctx.state,x.state,metrics,ctx.config.halfLife),
  child:{value:stateValue(x.state)}}))
 if(!branches.length)return {stage:'unavailable',reason:'transition'}
 const item={branches}
 backup(item,ctx.config)
 // Preserve the endpoint field for existing consumers. oneStep and bands
 // use the same origin and alternative-interception envelope as planFrame.
 return {stage:'predicted',action,scenarios:menu,bands:item.bands,oneStep:item.value,
  branches:branches.map(({child,value,...b})=>({...b,value:child.value,oneStep:value}))}
}

export function planFrame(frame,config={}){
 const ctx=createDecisionContext(frame,config)
 if(!ctx)return {stage:'unavailable',reason:'contact-frame'}
 const budget={nodes:0,used:0,omitted:0,limit:ctx.config.maxTransitions}
 const policy=solve(frontier(ctx.state,budget),ctx.config,0,budget,budget.limit)
 return {stage:policy.action?'planned':'observe',root:ctx.state,tick:frame.tick,selected:frame.selected,
  policy,explored:budget.nodes,budget}
}
