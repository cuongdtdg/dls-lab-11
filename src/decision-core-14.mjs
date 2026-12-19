// Stateful offline DLS forward model and planner.
// This file intentionally has no actuator, device, replay, clock or game I/O.
import {Q, step, readQueues, transition} from '../engine/index.mjs'
import {route} from '../engine/core/scratch/DLS27-field-167/predict.mjs'
import {liftB, shotParams, shotBall} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import {build, reach, dist, angle, inside} from './space.mjs'
import {prepare, threat} from './territory.mjs'
import {valueAt} from './opportunity.mjs'
import {controlMarginBounds} from '../research/decision-model-13.mjs'

const GRID={cols:27,rows:18,width:76,height:114}
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const finite=(x,d=0)=>Number.isFinite(x)?x:d
const copyArray=a=>Array.isArray(a)?a.slice():a
const degToEngine=d=>Math.round(8192+d*16384/360)&16383

function cloneActor(a){
 return {...a,p:{...a.p},base:copyArray(a.base),keep:copyArray(a.keep),r:a.r,drift:a.drift}
}

function stateView(state){
 // territory.mjs consumes the same actor shape as space.build(). Keep the
 // state-owned position authoritative and derive xy for that read-only view.
 const actors=state.actors.map(a=>({...a,xy:[a.x,a.y]}))
 const friends=actors.filter(a=>a.team===state.team)
 const foes=actors.filter(a=>a.team!==state.team)
 const me=actors.find(a=>a.id===state.selected)??actors[0]
 return {...state,people:actors,friends,foes,me,base:me?[me.x,me.y]:[0,0],end:[0,state.sign*57]}
}

function initialState(frame,config={}){
 const geometry=prepare(build(frame))
 const owner=frame.owners?.length===1?frame.owners[0]:null
 const actors=geometry.people.map(a=>({
  id:a.id,team:a.p.team,slot:a.p.slot,own:a.own,valid:a.valid,p:a.p,
  x:a.xy[0],y:a.xy[1],z:a.p.z/Q,vx:a.p.vx/Q,vy:a.p.vy/Q,
  angle:a.p.angle,mode:a.p.mode,anim:a.p.anim,task:a.task,energy:a.p.energy,
  has:a.p.has,r:a.r,drift:a.drift,delay:0,base:[0,a.xy[0],a.xy[1],a.p.vx/Q,a.p.vy/Q],
  keep:[0,a.xy[0],a.xy[1],a.p.vx/Q,a.p.vy/Q],
  goal:[clamp(a.xy[0]+a.p.vx/Q*30,-37.5,37.5),clamp(a.xy[1]+a.p.vy/Q*30,-56.5,56.5)],
  run:a.p.run,smooth:a.p.smooth
 }))
 const selected=frame.selected
 const team=frame.players[selected].team
 return {
  frame,ground:frame.ground,sign:geometry.sign,team,selected,controlReady:true,
  selectedHypothesis:selected,phase:frame.phase,tick:frame.tick,time:0,
  ball:frame.ball.slice(),actors,owner,
  possession:owner==null?'free':frame.players[owner].team===team?'ours':'opponent',
  queues:readQueues(frame),contact:null,contactEvent:null,
  tasks:Object.fromEntries(actors.map(a=>[a.id,{engine:a.task,role:'observed'}])),
  history:[],terminal:false,
  uncertaintyTicks:config.uncertaintyTicks??0
 }
}

function actorTarget(actor){
 return actor.goal??[actor.x,actor.y]
}

// Uses the recovered route model when the actor has a supported movement mode.
// The fallback is a bounded kinematic step for actors without a route clip.
function advanceActor(actor,target,ticks){
 const a=cloneActor(actor),dt=Math.max(0,Math.floor(ticks))
 if(!dt)return a
 const p={...a.p,x:Math.round(a.x*Q),y:Math.round(a.y*Q),vx:Math.round(a.vx*Q),vy:Math.round(a.vy*Q),
  angle:a.angle,run:a.run,drift:[Math.round(a.vx*Q),Math.round(a.vy*Q)],smooth:a.smooth,
  goal:[Math.round(target[0]*Q),Math.round(target[1]*Q)],target:a.p.target??8192}
 let path=null
 try{path=route(p,dt,false)}catch{path=null}
 if(path?.length){
  const last=path.at(-1),prev=path.at(-2)??[p.x,p.y]
  a.x=last[0]/Q;a.y=last[1]/Q
  a.vx=(last[0]-prev[0])/Q;a.vy=(last[1]-prev[1])/Q
  a.run=last[2]??a.run;a.goal=target
 }else{
  const dx=target[0]-a.x,dy=target[1]-a.y,d=Math.hypot(dx,dy)||1
  const speed=Math.max(.01,Math.hypot(a.vx,a.vy),finite(a.r?.[1],0)/Q)
  const move=Math.min(d,speed*dt)
  a.x+=dx/d*move;a.y+=dy/d*move;a.vx=dx/d*speed;a.vy=dy/d*speed;a.goal=target
 }
 a.base=[0,a.x,a.y,a.vx,a.vy];a.keep=a.base.slice();a.p={...a.p,x:Math.round(a.x*Q),y:Math.round(a.y*Q),vx:Math.round(a.vx*Q),vy:Math.round(a.vy*Q)}
 return a
}

function advanceAll(state,ticks,controlledTarget=null){
 const next={...state,actors:state.actors.map(cloneActor),time:state.time+ticks,tick:state.tick+ticks}
 next.actors=next.actors.map(a=>{
  const target=a.id===state.selected&&controlledTarget?controlledTarget:actorTarget(a)
  return advanceActor(a,target,ticks)
 })
 // A free or opponent-controlled ball continues through the physics step.
 // A possession response may replace it with an explicit contact point later.
 if(state.possession==='free'||state.possession==='opponent'){
  next.ball=state.ball.slice()
  for(let i=0;i<ticks;i++)next.ball=step(next.ball,state.ground)
 }
 next.queues=state.queues
 return next
}

function launchBall(state,actor,action){
 const origin=state.ball.slice()
 const theta=degToEngine(action.deg)
 if(action.family==='shot'&&actor?.p){
  try{return shotBall(origin,actor.p,theta,shotParams(actor.p,action.n,false))}catch{}
 }
 const n=clamp(action.n??10,1,30)
 const speed=action.family==='groundPass'?liftB(n):action.family==='loftPass'?Math.trunc(3471+(20292-3471)*n/30):Math.trunc(5340+(21092-5340)*n/30)
 const vz=action.family==='loftPass'?Math.trunc(speed*.44):Math.trunc(speed*215/2048)
 const horizontal=Math.sqrt(Math.max(0,speed*speed-vz*vz))
 const rad=theta*Math.PI/8192
 const vx=Math.trunc(horizontal*Math.sin(rad)),vy=-Math.trunc(horizontal*Math.cos(rad))
 return [...origin,vx,vy,vz,Math.trunc(vy/8),-Math.trunc(vx/8),0,Math.trunc(Math.hypot(vx,vy,vz))]
}

function ballPath(ball,ground,horizon=180){
 const path=[ball],b0=ball.slice();let b=b0
 for(let i=1;i<=horizon;i++){b=step(b,ground);path.push(b);if(Math.abs(b[0])>=38*Q||Math.abs(b[1])>=57*Q)break}
 return path
}

function targetFor(actor,lead=18){return [actor.x+actor.vx*lead,actor.y+actor.vy*lead]}
function forwardTeammates(state){
 const me=state.actors.find(a=>a.id===state.selected)
 return state.actors.filter(a=>a.team===state.team&&a.id!==state.selected&&a.valid)
  .map(a=>({...a,lead:targetFor(a),forward:((a.y-me.y)*state.sign)}))
  .filter(a=>inside(a.lead)).sort((a,b)=>b.forward-a.forward)
}

function generateActions(state,config={}){
 if(state.terminal||!state.controlReady)return []
 const me=state.actors.find(a=>a.id===state.selected)
 if(!me||!me.valid)return []
 const actions=[]
 if(state.possession==='ours'&&state.owner===me.id){
  const baseAngle=angle([0,0],[me.vx,me.vy])
  for(const d of [baseAngle,baseAngle+35,baseAngle-35,baseAngle+90,baseAngle-90]){
   const rad=d*Math.PI/180,stepLen=clamp(Math.hypot(me.vx,me.vy)*30,4,12)
   const to=[me.x-Math.sin(rad)*stepLen,me.y+Math.cos(rad)*stepLen]
   if(inside(to))actions.push({family:'carry',actor:me.id,target:to,deg:d,n:0,duration:30,kind:'Dẫn bóng'})
  }
  const mates=forwardTeammates(state)
  for(const a of mates.slice(0,4)){
   const d=dist(me.xy??[me.x,me.y],a.lead),deg=angle([me.x,me.y],a.lead)
   actions.push({family:'groundPass',actor:me.id,target:a.lead,receiver:a.id,deg,n:clamp(Math.round(5+d*.35),4,25),duration:Math.max(12,Math.ceil(d/.45)),kind:'Chuyền sệt'})
   if(d>14)actions.push({family:'loftPass',actor:me.id,target:a.lead,receiver:a.id,deg,n:clamp(Math.round(7+d*.3),6,28),duration:Math.max(15,Math.ceil(d/.35)),kind:'Chuyền bổng'})
  }
  const goal=[0,state.sign*57],gd=dist([me.x,me.y],goal)
  if(gd<40){for(const x of [-3,0,3]){const target=[x,state.sign*57],deg=angle([me.x,me.y],target)
   actions.push({family:'shot',actor:me.id,target,deg,n:clamp(Math.round(5+gd*.27),4,20),duration:24,kind:'Sút'})}}
 }else if(state.possession==='opponent'&&state.owner!=null){
  const owner=state.actors.find(a=>a.id===state.owner)
  if(owner){
   actions.push({family:'press',actor:me.id,target:[owner.x,owner.y],deg:angle([me.x,me.y],[owner.x,owner.y]),n:0,duration:20,kind:'Áp sát'})
   actions.push({family:'cover',actor:me.id,target:[owner.x,owner.y+state.sign*5],deg:angle([me.x,me.y],[owner.x,owner.y+state.sign*5]),n:0,duration:20,kind:'Chặn cửa'})
  }
 }else{
  actions.push({family:'intercept',actor:me.id,target:[state.ball[0]/Q,state.ball[1]/Q],deg:0,n:0,duration:20,kind:'Đón bóng'})
 }
 return actions.slice(0,config.maxCandidates??24)
}

function contactTimes(state,target){
 const own=state.actors.filter(a=>a.team===state.team&&a.valid).map(a=>({id:a.id,t:reach(a,target)}))
 const opp=state.actors.filter(a=>a.team!==state.team&&a.valid).map(a=>({id:a.id,t:reach(a,target)}))
 own.sort((a,b)=>a.t-b.t);opp.sort((a,b)=>a.t-b.t)
 return {own:own[0]??{id:null,t:391},opp:opp[0]??{id:null,t:391}}
}

function actionKey(action){
 if(action.key)return action.key
 if(action.family==='loftPass')return 'C'
 if(action.family==='groundPass'||action.family==='shot')return 'B'
 return null
}

// Keep the input queue in the child state. This is a pure packet transition,
// not a device call. It prevents a future action from being planned as if the
// previous press had already disappeared.
function queueAfter(state,action,ticks){
 const key=actionKey(action)
 if(!key||!state.queues?.[key])return state.queues
 let queues=state.queues
 const angleValue=degToEngine(action.deg??0)
 for(let i=0;i<Math.max(1,ticks);i++){
  const edge={}
  edge[key]=i===ticks-1?{released:true}:i===0?{pressed:true,held:true}:{held:true}
  queues=transition(queues,edge,angleValue,true).queues
 }
 return queues
}

function tasksAfter(state,action,response){
 const tasks=Object.fromEntries(Object.entries(state.tasks??{}).map(([id,t])=>[id,{...t}]))
 const set=(id,role)=>{if(id!=null)tasks[id]={...(tasks[id]??{}),role}}
 if(action.family==='carry')set(action.actor,'carrier')
 if(action.family==='press')set(action.actor,'press')
 if(action.family==='cover')set(action.actor,'cover')
 if(action.family==='intercept')set(action.actor,response.owner===action.actor?'intercept':'recover')
 if(action.family==='shot')set(action.actor,'shot')
 if(action.receiver!=null)set(action.receiver,response.owner===action.receiver?'receiver':'contested-receiver')
 if(response.owner!=null&&response.owner!==action.actor&&action.family!=='shot')set(response.owner,'carrier')
 return tasks
}

function nextStateFor(state,action,response,updated){
 const next={...updated,history:[...state.history,{action:action.family,response:response.label,time:updated.time}],
  contact:response.label}
 if(Object.hasOwn(response,'owner'))next.owner=response.owner
 if(Object.hasOwn(response,'possession'))next.possession=response.possession
 if(Object.hasOwn(response,'selected')){
  next.selected=response.selected
  next.selectedHypothesis=response.selected
 }
 if(Object.hasOwn(response,'controlReady'))next.controlReady=response.controlReady
 next.queues=queueAfter(state,action,Math.max(1,updated.time-state.time))
 next.tasks=tasksAfter(state,action,response)
 next.contactEvent={label:response.label,actor:response.owner??null,tick:updated.tick,ball:(response.ball??updated.ball).slice()}
 if(!Object.hasOwn(response,'ball')&&next.owner!=null){
  const owner=next.actors.find(a=>a.id===next.owner)
  if(owner)next.ball=[Math.round(owner.x*Q),Math.round(owner.y*Q),owner.z??next.ball[2],Math.round(owner.vx*Q),Math.round(owner.vy*Q),next.ball[5],...next.ball.slice(6)]
 }
 next.terminal=!!response.terminal
 return next
}

function transitionAction(state,action){
 const me=state.actors.find(a=>a.id===state.selected)
 const duration=Math.max(1,action.duration??20)
 const moved=advanceAll(state,duration,action.target)
 const actor=moved.actors.find(a=>a.id===state.selected)
 if(action.family==='carry'){
  const pressure=contactTimes(state,action.target)
  const ball=[Math.round(actor.x*Q),Math.round(actor.y*Q),state.ball[2],Math.round(actor.vx*Q),Math.round(actor.vy*Q),state.ball[5],...state.ball.slice(6)]
  const success={label:'carry-control',owner:state.selected,possession:'ours',ball,terminal:false}
  const branches=[{...success,state:nextStateFor(state,action,success,moved)}]
  if(pressure.opp.t<=duration+2){const duel={label:'carry-duel',owner:null,possession:'contested',ball,terminal:true};branches.push({response:duel,state:nextStateFor(state,action,duel,moved)})}
  return branches
 }
 if(action.family==='intercept'){
  const target=[state.ball[0]/Q,state.ball[1]/Q],near=contactTimes(state,target)
  const ball=[...state.ball];
  if(near.own.t<=near.opp.t){const hit={label:'intercept-control',owner:state.selected,possession:'ours',ball,terminal:false,controlReady:true};return [{response:hit,state:nextStateFor(state,action,hit,moved)}]}
  const miss={label:'intercept-lost',owner:null,possession:'free',ball,terminal:true};return [{response:miss,state:nextStateFor(state,action,miss,moved)}]
 }
 if(action.family==='press'||action.family==='cover'){
  const owner=state.actors.find(a=>a.id===state.owner),d=owner?dist([me.x,me.y],[owner.x,owner.y]):391
  const hold={label:'pressure-applied',owner:state.owner,possession:'opponent',terminal:false}
  const escape={label:'carrier-escapes',owner:state.owner,possession:'opponent',terminal:true}
  return [{response:d<8?hold:escape,state:nextStateFor(state,action,d<8?hold:escape,moved)}]
 }
 const launch=launchBall(state,me,action),path=ballPath(launch,state.ground),times=contactTimes(state,action.target)
 const branches=[]
 if(action.family==='shot'){
  const keeper=state.actors.find(a=>a.team!==state.team&&a.slot===0)
  const keeperReach=keeper?reach(keeper,action.target):391
  // A shot releases control. The goal and save outcomes are terminal at this
  // decision horizon, so no later action is generated from a stale shooter.
  const goal={label:'goal-corridor',owner:null,possession:'terminal',ball:path.at(-1),terminal:true}
  branches.push({response:goal,state:nextStateFor(state,action,goal,moved)})
  if(keeper&&keeperReach<=duration){const save={label:'keeper-intervention',owner:null,possession:'free',ball:path.at(-1),terminal:true};branches.push({response:save,state:nextStateFor(state,action,save,moved)})}
  return branches
 }
 const receiver=action.receiver,ownWin=times.own.id===receiver&&times.own.t+2<times.opp.t,duel=Math.abs(times.own.t-times.opp.t)<=2
 if(ownWin){
  const handed={label:'receiver-contact',owner:receiver,possession:'ours',ball:[Math.round(action.target[0]*Q),Math.round(action.target[1]*Q),4119,0,0,0,0,0,0,0],selected:receiver,controlReady:true,terminal:false}
  branches.push({response:handed,state:nextStateFor(state,action,handed,moved)})
  const pending={label:'receiver-handoff-pending',owner:receiver,possession:'ours',ball:handed.ball,selected:state.selected,controlReady:false,terminal:true}
  branches.push({response:pending,state:nextStateFor(state,action,pending,moved)})
 }else if(duel){const r={label:'contact-duel',owner:null,possession:'contested',ball:path.at(-1),terminal:true};branches.push({response:r,state:nextStateFor(state,action,r,moved)})
 }else{const r={label:'opponent-interception',owner:times.opp.id,possession:'opponent',ball:path.at(-1),terminal:true};branches.push({response:r,state:nextStateFor(state,action,r,moved)})}
 return branches
}

function fieldFor(state,corridor=[]){
 const view=stateView(state),values=[]
 const own=view.friends.filter(a=>a.valid),foes=view.foes.filter(a=>a.valid)
 for(let j=0;j<GRID.rows;j++)for(let i=0;i<GRID.cols;i++){
  const at=[(j+.5)*GRID.width/GRID.rows-38,((i+.5)*GRID.height/GRID.cols-57)*state.sign]
  const ownTimes=own.map(a=>reach(a,...at)).filter(Number.isFinite),foeTimes=foes.map(a=>reach(a,...at)).filter(Number.isFinite)
  const ownMin=ownTimes.length?Math.min(...ownTimes):391,foeMin=foeTimes.length?Math.min(...foeTimes):391
  const margin=controlMarginBounds({earliest:ownMin,latest:ownMin+state.uncertaintyTicks},{earliest:foeMin,latest:foeMin+state.uncertaintyTicks})
  const t=corridor.length?corridor.reduce((best,x)=>Math.abs(x.at[0]-at[0])+Math.abs(x.at[1]-at[1])<best.d?{d:Math.abs(x.at[0]-at[0])+Math.abs(x.at[1]-at[1]),t:x.time}:best,{d:Infinity,t:0}).t:0
  values.push({...margin,x:at[0],y:at[1],time:t,threat:threat(view,at,t),space:valueAt(view,at,t)})
 }
 return {rows:GRID.rows,cols:GRID.cols,values,guaranteedCount:values.filter(v=>v.classification==='guaranteed-own').length,
  contestedCount:values.filter(v=>v.classification==='contested').length,threatGain:values.reduce((n,v)=>n+Math.max(0,v.threat),0)}
}

function stateValue(state,field){
 const possession=state.possession==='ours'?1:state.possession==='opponent'?-1:0
 const me=state.actors.find(a=>a.id===state.selected),carrier=state.actors.find(a=>a.id===state.owner)
 const goal=[0,state.sign*57],ballY=(carrier?.y??state.ball[1]/Q)
 const progress=clamp((ballY*state.sign+57)/114,0,1)
 const space=(field.guaranteedCount??0)/Math.max(1,field.values.length)
 const exposure=(field.contestedCount??0)/Math.max(1,field.values.length)
 const safety=state.possession==='opponent'?-1:state.possession==='contested'?0:1
 const shooter=carrier??me
 const shotPotential=shooter?Math.max(0,1-dist([shooter.x,shooter.y],goal)/57):0
 return [safety,1-exposure,1,1,shotPotential,progress,space,possession,1-exposure]
}

function compose(parent,bounds,gamma=.8){
 const lower=bounds?.lower??bounds??parent,upper=bounds?.upper??bounds??parent
 return {
  lower:lower.map((v,i)=>(1-gamma)*(parent[i]??0)+gamma*v),
  upper:upper.map((v,i)=>(1-gamma)*(parent[i]??0)+gamma*v)
 }
}
function compare(a,b){for(let i=0;i<Math.min(a.length,b.length);i++){if(a[i]!==b[i])return a[i]-b[i]}return 0}
function stateKey(s,d){
 const actors=s.actors.map(a=>[
  a.id,Math.round(a.x*16),Math.round(a.y*16),Math.round(a.vx*16),Math.round(a.vy*16),
  a.task??-1,a.mode??-1,a.anim??-1,a.has?1:0
 ].join(',')).join(';')
 const tasks=Object.entries(s.tasks??{}).map(([id,t])=>`${id}:${t.role??''}`).join(';')
 return `${d}/${s.time}/${s.owner??'free'}/${s.selected}/${Math.round(s.ball[0]/1024)}/${Math.round(s.ball[1]/1024)}/${s.possession}/${s.controlReady}/${actors}/${tasks}`
}

function solve(state,config,depth,memo){
 const key=stateKey(state,depth);if(memo.has(key))return memo.get(key)
 const field=fieldFor(state),base=stateValue(state,field)
 if(state.terminal||depth>=config.maxDepth||!state.controlReady){const leaf={value:{lower:base,upper:base},action:null,branches:[],state,field};memo.set(key,leaf);return leaf}
 const candidates=[]
 for(const action of generateActions(state,config)){
  const branches=transitionAction(state,action).map(outcome=>{
   const child=solve(outcome.state,config,depth+1,memo)
   const childValue=compose(base,child.value,config.futureWeight??.8)
   return {...outcome,child,value:childValue}
  })
  if(!branches.length)continue
  const guaranteed=branches.reduce((acc,b)=>acc?acc.map((v,i)=>Math.min(v,b.value.lower[i])):b.value.lower.slice(),null)
  const possible=branches.reduce((acc,b)=>acc?acc.map((v,i)=>Math.max(v,b.value.upper[i])):b.value.upper.slice(),null)
  candidates.push({action,branches,guaranteed,possible,state,field})
 }
 candidates.sort((a,b)=>compare(b.guaranteed,a.guaranteed)||compare(b.possible,a.possible))
 const best=candidates[0]??{value:{lower:base,upper:base},action:null,branches:[],state,field}
 if(best.action)best.value={lower:best.guaranteed,upper:best.possible}
 memo.set(key,best);return best
}

export function createDecisionContext(frame,config={}){
 if(!frame?.ok||frame.phase!==1||!frame.ground)return null
  return {state:initialState(frame,config),config:{maxDepth:config.maxDepth??3,maxCandidates:config.maxCandidates??24,uncertaintyTicks:config.uncertaintyTicks??0,futureWeight:config.futureWeight??.8}}
}

export function forwardAction(frame,candidate,config={}){
 const context=createDecisionContext(frame,config);if(!context)return {stage:'unavailable',reason:'frame'}
 const actions=generateActions(context.state,context.config)
 const action=typeof candidate==='number'?actions[candidate]:actions.find(a=>a.family===candidate?.family&&a.target?.[0]===candidate?.target?.[0]&&a.target?.[1]===candidate?.target?.[1])
 if(!action)return {stage:'unavailable',reason:'candidate'}
 return {stage:'predicted',action,branches:transitionAction(context.state,action).map(x=>({response:x.response,state:x.state,value:stateValue(x.state,fieldFor(x.state))}))}
}

export function planFrame(frame,config={}){
 const context=createDecisionContext(frame,config);if(!context)return {stage:'unavailable',reason:'frame'}
 const memo=new Map(),policy=solve(context.state,context.config,0,memo)
 return {stage:'planned',tick:frame.tick,selected:frame.selected,root:context.state,policy,explored:memo.size}
}

export {fieldFor,generateActions,transitionAction,stateValue,initialState}
