// Offline build 167. The root adapter is the only reader of a decoded frame.
// Policies are conditional on observing their child event and selected player.
import {Q,step} from '../engine/index.mjs'
import {initialState,view,race,pos,forecastPose} from './forward-state-14.mjs'
import {keyOf,activeKeys,loftProposal} from './forward-kick-14.mjs'
import {transitionAction} from './forward-events-14.mjs'
import {inside,angle,dist,reach,xy,canAt} from './space.mjs'
import {windowAt,threat} from './territory.mjs'
import {strength} from './passing.mjs'
import {controlMarginBounds} from '../research/decision-model-13.mjs'
import {liftB,passRow,shotParams,shotBall,correct,free} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import {command} from '../engine/core/scratch/DLS27-contact-167/model.mjs'

export {initialState,transitionAction}
const rows=18,cols=27
const eta=(a,at,keep)=>reach(a,at[0],at[1],keep)
// Move screens on the same clock as the outlet. Do not use territory.forecast's
// 45-tick clamp to represent an arbitrary future release.
function screens(v,time){
 if(!time)return v
 const cache=v.screens??=new Map()
 const t=Math.min(time,390)
 if(!cache.has(t)){
  const project=a=>({id:a.id,p:a.p,xy:xy(forecastPose(a.p,t))})
  cache.set(t,{sign:v.sign,friends:v.friends.map(project),foes:v.foes.map(project)})
 }
 return cache.get(t)
}
const destination=(at,deg,d)=>[at[0]-d*Math.sin(deg*Math.PI/180),at[1]+d*Math.cos(deg*Math.PI/180)]

// Envelope of early redirection and retention of delayed orders. A team can
// contest an arrival even if both sides reach the cell before the ball.
function cell(s,v,at,time=0,height=0){
 const teams=[{earliest:391,latest:391},{earliest:391,latest:391}]
 for(const a of s.actors){
  if(!a.valid||height>Math.max(a.h,4119/Q))continue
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
 const v=view(s),values=[]
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const at=[(j+.5)*76/rows-38,((i+.5)*114/cols-57)*s.sign]
  let nearest=null,d=Infinity
  for(const c of corridor){
   const gap=dist(at,c.at)
   if(gap<d){d=gap;nearest=c}
  }
  values.push(cell(s,v,at,nearest?.time??0,nearest?.height??0))
 }
 return {rows,cols,values,guaranteedCount:values.filter(c=>c.lower>0).length,
  contestedCount:values.filter(c=>c.lower<=0&&c.upper>=0).length}
}

// A sparse tactical field is evaluated at the ball and moving outlets. Use
// the same cell equation as the dense diagnostic map, without scoring empty
// squares equally. Pass rows are proposals; every chosen action is simulated.
function outlets(s,v,from,own,oncoming){
 const list=[]
 for(const a of own?v.friends:v.foes){
  if(!a.valid||!a.slot||a.id===s.owner||s.owner==null&&a.id===s.selected)continue
  const start=dist(from,a.xy)
  const n=strength(start,s.ground),row=passRow(liftB(n),s.ground)
  const opening=oncoming?.k??n+s.inputDelay+15
  const feet=xy(forecastPose(a.p,opening))
  const sign=own?s.sign:-s.sign
  const screen=screens(v,opening)
  const line=(own?screen.foes:screen.friends).map(r=>sign*r.xy[1]).sort((a,b)=>b-a)[1]
  const offside=feet[1]*sign>Math.max(0,line??57,sign*from[1])
  let at=feet,t=0,reachable=false
  // Two fixed-point iterations for a moving receiver.
  for(let k=0;k<2;k++){
   const distance=dist(from,at)*Q
   const j=row.y.findIndex(y=>y>=distance)
   reachable=j>=0&&j+1<=s.lookahead
   t=opening+(reachable?j+1:s.lookahead)
   at=xy(forecastPose(a.p,t))
  }
  if(!inside(at))continue
  const c=cell(s,v,at,t,4119/Q)
  const edge=own?c.lower:-c.upper
  const value=own?c.attack:c.counter
  // A C command reaches a different point on the run. Solve on the first
  // bounce of the loft proposal rather than reusing the B endpoint.
  let landing=feet,loft,when
  for(let j=0;j<2;j++){
   loft=loftProposal(dist(from,landing),s.ground)
   when=(oncoming?.k??loft.n+s.inputDelay+15)+loft.ticks
   landing=xy(forecastPose(a.p,when))
  }
  const air=inside(landing)?cell(s,v,landing,when,loft.height):null
  const aerial=air?{target:landing,n:loft.n,time:when,edge:own?air.lower:-air.upper,
   value:own?air.attack:air.counter}:null
  list.push({id:a.id,at,n,time:t,edge,value,cell:c,offside,reachable,aerial})
 }
 return list.sort((a,b)=>Number(a.offside)-Number(b.offside)||Number(b.edge>0)-Number(a.edge>0)||
  b.value-a.value||b.edge-a.edge)
}

function analysis(s){
 const v=view(s),at=pos(s.ball),ranks=s.owner==null&&!s.terminal?race(s):[]
 const candidate=ranks.find(r=>r.id===s.selected)
 const from=candidate?pos(candidate.point):at
 const own=s.possession!=='opponent'
 const exits=s.terminal||!s.controlReady?[]:outlets(s,v,from,own,candidate)
 return {v,at,from,exits,ranks,candidate,ball:cell(s,v,at,0,s.ball[2]/Q)}
}

// Signed visible goal aperture. Possession under pressure has a second
// possible successor, the opponent's opportunity after a turnover. No
// estimated frequency is attached to the endpoints.
export function stateValue(s,field=analysis(s)){
 if(s.goal)return {lower:s.goal,upper:s.goal}
 const a=field.ball?field:analysis(s)
 const {ball,exits}=a
 if(s.event==='out'||s.event==='offside')return {lower:0,upper:0}
 if(['unresolved-kick','no-compatible-clip'].includes(s.event))
  return {lower:-ball.counter,upper:ball.attack}
 if(s.owner==null){
  const first=a.ranks[0]
  const c=first?cell(s,a.v,pos(first.point),first.k,first.point[2]/Q):ball
  return {lower:Math.min(0,-c.counter),upper:Math.max(0,c.attack)}
 }
 const ours=s.possession==='ours',direct=ours?ball.attack:ball.counter
 const opportunity=Math.max(direct,...exits.filter(x=>x.edge>0&&!x.offside&&x.reachable).map(x=>x.value))
 const margin=ours?ball.lower:-ball.upper
 const downside=margin>0?direct:-(ours?ball.counter:ball.attack)
 return ours?{lower:downside,upper:opportunity}:{lower:-opportunity,upper:-downside}
}

// Invert the unopposed nominal shot to propose powers. The real evaluation
// uses the release pose, assisted aim, clip, screens, keeper and ball spin.
function shots(s,ctx){
 const {from,v}=ctx,sign=s.sign,p=s.players[s.selected]
 const O=from.map(x=>Math.round(x*Q)).concat(ctx.candidate?.point[2]??s.ball[2])
 if(Math.hypot(Math.max(0,Math.abs(from[0])-4),57-sign*from[1])>=40)return []
 const future=screens(v,ctx.candidate?.k??0)
 const g=future.foes.find(a=>!a.slot),window=windowAt(future,from)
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
   const t=n+(line.h??180)
   if(!best||t<best.t)best={t,n}
  }
  if(best)choices.push({family:'shot',target,deg,n:best.n})
 }
 return choices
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
 if(s.possession==='opponent'){
  const owner=s.players[s.owner],lead=xy(forecastPose(owner,Math.max(1,p.latency)))
  const cover=destination(lead,angle(lead,[0,-57*s.sign]),ctx.v.me.v*30)
  return [lead,cover,...exits.slice(0,2).map(o=>o.at)].filter(inside).map((target,i)=>({
   actor,family:i?'cover':'press',target,deg:angle(at,target),duration:30}))
 }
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
  add(0,{family:'intercept',target,deg:angle(at,target)})
 }else{
  const forward=angle(at,ctx.v.end),axis=p.angle*360/16384-180
  for(const deg of new Set([forward,axis,forward-60,forward+60])){
   const target=destination(at,deg,ctx.v.me.v*30)
   if(inside(target))add(0,{family:'carry',target,deg,duration:30})
  }
 }
 for(const shot of shots(s,ctx))add(1,shot)
 for(const x of exits){
  const target=x.at,deg=angle(from,target),receiver=x.id
  if(x.reachable)add(2,{family:'groundPass',receiver,target,deg,n:x.n})
 }
 const aerial=exits.filter(x=>x.aerial).sort((a,b)=>Number(a.offside)-Number(b.offside)||
  Number(b.aerial.edge>0)-Number(a.aerial.edge>0)||b.aerial.value-a.aerial.value)
 for(const {id:receiver,aerial:{target,n}} of aerial)
  add(3,{family:'loftPass',receiver,target,deg:angle(from,target),n})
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
   if(!a.valid||height>a.h||!canAt(a,...at,time,false))continue
   const retained=canAt(a,...at,time,true)
   const value=threat(screens(ctx.v,time),at,0,!own)*2**(-time/halfLife)
   return {id:a.id,at,time,height,retained,own,turnover:own?-value:value}
  }
 }
 return null
}

// Duration-aware terminal potential. No per-edge reward for keeping the ball.
// A policy compares modeled intervals by minimax regret against other actions.
// Bounds span simulated scenarios only; omitted actions have no certified bound.
function solve(s,cfg,depth,budget){
 budget.nodes++
 const ctx=analysis(s),value=stateValue(s,ctx)
 const leaf=reason=>({state:s,value,action:null,branches:[],reason})
 if(s.terminal||!s.controlReady||depth>=cfg.maxDepth||s.time>=cfg.horizon)return leaf('frontier')
 const options=generateActions(s,cfg,ctx)
 const candidates=[]
 for(const action of options.slice(0,cfg.maxCandidates)){
  const branches=transitionAction(s,action).map(outcome=>{
   const child=solve(outcome.state,cfg,depth+1,budget)
   const gamma=2**(-outcome.response.duration/cfg.halfLife)
   const value={lower:gamma*child.value.lower,upper:gamma*child.value.upper}
   const alternative=exposure(s,outcome.state,ctx,cfg.halfLife)
   if(alternative?.own)value.lower=Math.min(value.lower,alternative.turnover)
   else if(alternative)value.upper=Math.max(value.upper,alternative.turnover)
   return {...outcome,child,value,alternative}
  })
  if(!branches.length)continue
  const lower=Math.min(...branches.map(b=>b.value.lower))
  const upper=Math.max(...branches.map(b=>b.value.upper))
  candidates.push({action,branches,value:{lower,upper}})
 }
 if(!candidates.length)return leaf('no-command')
 for(const a of candidates){
  a.regret=Math.max(0,...candidates.filter(b=>a!==b).map(b=>b.value.upper-a.value.lower))
 }
 candidates.sort((a,b)=>a.regret-b.regret||b.value.upper-a.value.upper||b.value.lower-a.value.lower)
 return {state:s,...candidates[0],alternatives:candidates.map(({action,value,regret})=>({action,value,regret})),
  omitted:Math.max(0,options.length-cfg.maxCandidates)}
}

export function createDecisionContext(frame,config={}){
 if(!frame?.ok||frame.phase!==1||!frame.ground||frame.tier!=='contact'||
    !frame.players[frame.selected]?.active||!frame.players[0].active||!frame.players[11].active)return null
 const cfg={maxDepth:3,maxCandidates:6,horizon:390,halfLife:390,lookahead:180,
  inputDelay:2,assist:2,uncertaintyTicks:0,...config}
 for(const key of ['maxDepth','maxCandidates','horizon','halfLife','lookahead','inputDelay'])
  if(!Number.isInteger(cfg[key])||cfg[key]<1)throw RangeError(key)
 if(cfg.lookahead>389||![0,1,2].includes(cfg.assist)||!Number.isInteger(cfg.uncertaintyTicks)||
    cfg.uncertaintyTicks<0)throw RangeError('prediction settings')
 return {state:initialState(frame,cfg),config:cfg}
}

export function forwardAction(frame,candidate,config={}){
 const ctx=createDecisionContext(frame,config)
 if(!ctx)return {stage:'unavailable',reason:'contact-frame'}
 const actions=generateActions(ctx.state,ctx.config)
 const action=typeof candidate==='number'?actions[candidate]:actions.find(a=>
  a.family===candidate?.family&&(candidate.n==null||candidate.n===a.n)&&
  (candidate.deg==null||candidate.deg===a.deg)&&(candidate.receiver==null||candidate.receiver===a.receiver)&&
  (!candidate.target||a.target&&dist(a.target,candidate.target)===0))
 if(!action)return {stage:'unavailable',reason:'candidate'}
 return {stage:'predicted',action,branches:transitionAction(ctx.state,action).map(x=>({
  ...x,value:stateValue(x.state)}))}
}

export function planFrame(frame,config={}){
 const ctx=createDecisionContext(frame,config)
 if(!ctx)return {stage:'unavailable',reason:'contact-frame'}
 const budget={nodes:0},policy=solve(ctx.state,ctx.config,0,budget)
 return {stage:policy.action?'planned':'observe',root:ctx.state,tick:frame.tick,selected:frame.selected,
  policy,explored:budget.nodes}
}
