import {step,Q} from '../engine/index.mjs'
import {carry,delivery,probe,timingTest} from './attack.mjs'
import {angle,dist,point,reach,clamp,control,aperture} from './space.mjs'
import {strength,loftContext} from './passing.mjs'
import {nominalShot,shotSeeds,shotIssue,delta} from './finishing.mjs'
import {outlets,evaluate,valueAt} from './opportunity.mjs'
import {armTick} from './forward-kick-14.mjs'
import {defaults} from './forward-state-14.mjs'
import {choose} from './search.mjs'
import {applyBoundarySteering} from './kinematics-11.mjs'
import {annotateContact} from './contact-11.mjs'
import {attachHorizon} from './horizon-11.mjs'

// A CONTROL action has a destination after the incoming contact.  Keep the
// ball's measured arrival point separate from the receiver's intended first
// touch so a pass is judged by what it enables next.
function directedReceives(s,base,chase){
 const p=s.me,d=Math.min(10,Math.max(4,4+(p.v??0)*10)),goal=[0,57*s.sign]
 const targets=[
  ['forward',point(base,goal,d),'Đỡ bước một theo hướng tấn công'],
  ['inside',[base[0]*.35,base[1]+s.sign*d*.8],'Đưa bóng vào hành lang trong'],
  ['escape',[base[0]+(base[0]>=0?-d:d),base[1]+s.sign*d*.35],'Thoát áp lực trước lần chạm kế tiếp']
 ].filter(x=>Math.abs(x[1][0])<38&&Math.abs(x[1][1])<57)
 return targets.map(([name,to,reason],i)=>{
  const edge=control(s,to,chase.eta)
  return {...chase,kind:'Khống chế có hướng',to,time:chase.eta,when:chase.eta,
   deg:angle(base,to),margin:edge?.margin??chase.margin,
   opening:edge?.margin??chase.opening,value:aperture(to,s.sign),
   immediate:aperture(to,s.sign),controlIntent:'first-touch',
   receiveTarget:name,receiveRank:i,reason,safe:(edge?.margin??chase.margin)>0}
 })
}

// Fixed quotas instead of letting CPU scheduling decide which class is
// fully tested. The incumbent is always re-probed in addition to the quota.
function* requests(s,pilot,goal,quick){
 const {f,me,base}=s,p=me.p,i=pilot.intent
 if(i?.key&&f.tick<=i.until)yield {key:i.key,n:i.n,deg:i.deg,aimPoint:i.aimPoint,
  intended:i.intended,target:i.target,retested:true}
 const shots=shotSeeds(s,base)
 const origin=p.has?[(p.x+16*p.vx)/Q,(p.y+16*p.vy)/Q]:base
 const ms=s.outlets,route=pilot.target(me.id)
 const previous=pilot.history.findLast(q=>q.id!==me.id)
 const requested=ms.find(m=>m.id===goal?.receiver)
 const first=ms.find(m=>m.id===route?.id),near=ms.toSorted((a,b)=>a.len-b.len)[0]
 const third=ms.find(m=>m.id!==previous?.id&&m!==ms[0])
 const list=[...new Set([requested,first,ms[0],third,near,...ms].filter(Boolean))]
 const low=list.slice(0,4).map(m=>({key:'B',intended:'feet',target:m.id,
  deg:angle(origin,m.feet),n:strength(dist(origin,m.feet),f.ground),aimPoint:m.feet}))
 for(const m of list.slice(0,2))low.push({key:'B',intended:'run',target:m.id,
  deg:angle(origin,m.lead),aimPoint:m.lead,n:strength(dist(origin,m.lead),f.ground)})
 const high=list.filter(m=>loftContext(s,origin,m,17+Math.ceil(m.len/.25)).allowed)
 const far=high.toSorted((a,b)=>b.len-a.len)[0]
 const loft=[...new Set([high[0],far].filter(Boolean))].map(m=>({key:'C',intended:'loft',
  target:m.id,deg:angle(origin,m.at),n:clamp(Math.round(4+.55*m.len),6,28),aimPoint:m.at}))
 if(Math.abs(origin[0])>6&&origin[1]*s.sign>29){
  for(const key of ['C','B','A'])loft.push({key,intended:'cross',n:16,deg:angle(origin,[origin[0],s.sign*57])})
 }
 // Sweep both sides of goal at each of the two lowest powers before
 // trying harder shots. The old interleaving sampled the centre at
 // low power and would eliminate entire corners when the keeper blocked it.
 const sweep=shots.toSorted((a,b)=>a.n-b.n)
 if(quick){
  // Cycle through the inverse solutions, including both posts. Always
  // re-probe the incumbent and regenerate the requested receiver first.
  if(goal?.family==='shot'&&goal.point&&sweep.length){
   const keeper=s.foes.find(a=>!a.p.slot)
   if(keeper&&p.has){
    const aimPoint=[goal.point[0],s.end[1]]
    const solution=nominalShot(p,f.ball.slice(0,3),[keeper.p.x,keeper.p.y],s.sign,aimPoint,
     f.ground,n=>armTick(defaults,{n}))
    if(solution)yield {key:'A',intended:'shot',aimPoint,n:solution.n,deg:solution.deg}
   }
   const near=sweep.toSorted((a,b)=>Math.abs(a.aimPoint[0]-goal.point[0])-Math.abs(b.aimPoint[0]-goal.point[0]))
   yield near[f.tick%Math.min(4,near.length)]
  }
  if(sweep.length)for(let j=0;j<4;j++)yield sweep[(f.tick+6*j)%sweep.length]
  if(requested){
   for(const x of [...low,...loft])if(x.target===requested)yield x
  }
  // Keep a recycling outlet in the shortlist even when every forward
  // option was preferred by the coarse spatial ranking.
  const reset=ms.find(m=>m.free>0&&(m.feet[1]-base[1])*s.sign<0)
  if(reset)yield {key:'B',target:reset.id,intended:'feet',aimPoint:reset.feet,
   deg:angle(origin,reset.feet),n:strength(dist(origin,reset.feet),f.ground)}
  for(const x of [low[0],low[1],low.find(x=>x.intended==='run'),low[f.tick%low.length],loft[f.tick%loft.length]])
   if(x)yield x
  return
 }
 for(let j=0;j<Math.max(6,Math.min(14,sweep.length));j++){
  if(sweep[j])yield sweep[j]
  if(low[j])yield low[j]
  if(loft[j])yield loft[j]
 }
}
function shotRank(z){
 return Number(!z.robust)*4+Number(z.yaw.reserve<0)*2+Number(!!z.gk)
}
function command(z){
 return {kind:z.kind,key:z.key,n:z.n,deg:z.deg,target:z.target,retested:z.retested}
}
// Choose among freshly verified trajectories. Compare progress after the
// next touch, while charging the receiver's unserved turn time now.
export function prioritize(rows,goal,s){
 const safe=rows.filter(z=>z.safe&&!z.dominated)
 const shots=safe.filter(z=>z.shot)
 const ready=safe.filter(z=>!z.shot&&(!z.space?.turnDebt.some(t=>t>0)||z.follow))
 const forward=ready.filter(z=>z.net>0&&!z.cycle&&z.horizon.value>0)
 const escape=ready.filter(z=>!z.cycle)
 // Keep driving into space unless releasing buys a better continuation,
 // beats a line or escapes a closing defender before the next stride.
 const drive=forward.find(z=>!z.key&&!z.intercept&&z.progress>0)
 const build=drive?forward.filter(z=>(!z.key&&z.progress>0)||z.floor>drive.floor||
   (z.lines>drive.lines&&z.net>drive.net)||Math.min(...drive.slack)<Math.min(...z.slack)-z.space.turn&&z.when<drive.time):forward
 const outlet=escape.filter(z=>z.receiver!=null&&z.progress<=0&&
   (z.follow||Math.min(...z.slack)>z.space.turn))
 const run=escape.some(z=>!z.key&&z.progress>0)
 const pool=shots.length?shots:build.length?build:!run&&outlet.length?outlet:escape.length?escape:safe
 if(!pool.length)return
 const matches=z=>{
  if(!goal)return false
  if(z.shot)return goal.family==='shot'&&goal.point&&Math.sign(z.aimPoint[0])===Math.sign(goal.point[0])
  if(z.intercept)return goal.family==='intercept'
  if(z.key)return goal.receiver===z.receiver&&((z.key==='C'&&goal.family==='loftPass')||
    (z.key==='B'&&goal.family==='groundPass'))
  return false
 }
 // A strategic preference can break incomparability, never rescue a row
 // dominated on value, time and time left after turning.
 const spare=z=>Math.min(...z.slack)-z.space.turn
 const frontier=shots.length?shots.filter(z=>shotRank(z)===shotRank(shots[0])):
  pool.filter(z=>!pool.some(q=>q!==z&&q.floor>=z.floor&&q.time<=z.time&&spare(q)>=spare(z)&&
   q.net>=z.net&&(q.floor>z.floor||q.time<z.time||spare(q)>spare(z)||q.net>z.net)))
 let guided=frontier.find(matches)
 if(goal?.family==='carry'&&goal.point&&!shots.length){
  const toward=angle(s.base,goal.point)
  const error=z=>Math.abs(delta(toward,angle(s.base,z.to)))
  const candidates=frontier.filter(z=>!z.key&&!z.intercept&&error(z)<90)
  // The goal remains tactical guidance. Its heading is no longer sent
  // directly to the stick. An engine turn tick has the same cost as the
  // corresponding angular deviation, so a nearby incumbent wins ties.
  const score=z=>error(z)+(z.turnTicks??0)*360*64/16384
  guided=candidates.sort((a,b)=>score(a)-score(b)||
    (a.turnTicks??0)-(b.turnTicks??0)||error(a)-error(b))[0]
 }
 const best=guided??frontier[0]??pool[0]
 rows.unshift(...rows.splice(rows.indexOf(best),1))
 return guided
}
export function attack(s,incoming,chase,pilot,quick=false,goal=null){
 const {f,me}=s,p=me.p
 let ball=f.ball
 if(incoming)for(let i=0;i<p.eta;i++)ball=step(ball,f.ground)
 s.base=incoming?ball.slice(0,2).map(x=>x/Q):me.xy
 const base=valueAt(s,s.base),gap=keep=>Math.min(...s.foes.map(a=>reach(a,...s.base,keep)))-p.eta
 const moves=incoming?[{...chase,receiver:p.id,turnTicks:0,kind:'Khống chế',to:s.base,time:p.eta,when:p.eta,
  margin:gap(true),opening:gap(false),immediate:base,controlIntent:'first-touch',
  receiveTarget:'settle',receiveRank:0},
  ...directedReceives(s,s.base,{...chase,receiver:p.id,turnTicks:0})]:carry(s)
 const shots=[],rejected={},audit=[],seen=new Set(),checks={tested:0,accepted:0}
 const contested=incoming&&moves[0].margin<=0
 s.outlets=contested?[]:outlets(s,s.base)
 let tried=0,corrections=0
 function reject(req,why,extra={}){
  rejected[why]=(rejected[why]??0)+1
  audit.push({...command(req),why,...extra})
 }
 function tryOne(req){
  const k=[req.key,req.n,Math.round(req.deg*16384/360),req.target,req.intended].join('/')
  if(seen.has(k))return
  seen.add(k)
  if(incoming&&req.n+17>=p.eta)return reject(req,'deadline')
  tried++
  const z=delivery(s,req,incoming?ball:null)
  if(z.reject){
   reject(req,z.reject,{first:z.first,trajectory:z.trajectory})
   if(z.retry&&!req.refined&&corrections<2){
    corrections++
    tryOne({...z.retry,retested:false,refined:true})
   }
   return
  }
  if(z.shot&&z.retry&&z.narrow&&!req.refined&&corrections<2){
   corrections++;tryOne({...z.retry,retested:false,refined:true})
  }
  delete z.retry
  if(z.opening<=0||z.margin<=0||z.fast<=0||z.narrow)
   return reject(req,z.narrow?'keeper-core':z.opening<=0?'opening':z.margin<=0?'blocked':'redirect',
    {margin:z.margin,fast:z.fast,opening:z.opening})
  if(incoming){
   checks.tested++
   const t=timingTest(s,z)
   if(!t.ok)return reject(req,'timing-'+t.why)
   z.timing=t.tests;z.latest=f.tick+z.when-z.n-17;checks.accepted++
  }
  if(z.shot){
   const why=shotIssue(s,z,x=>probe(s,x),incoming)
   if(why)return reject(req,why)
   z.safe=true;z.terminal=true;z.objective='Dứt điểm'
   z.slack=[z.margin,z.fast]
   z.payoff=[z.immediate,z.gk?0:z.immediate]
   z.reason=z.gk?'Có thể bị thủ môn cản':'Qua khung trong mô hình'
   shots.push(z)
  }else moves.push(z)
 }
 if(!contested)for(const x of requests(s,pilot,goal,quick)){
  if(quick&&shots.length)break
  if(x.intended==='shot'&&shots.some(q=>shotRank(q)===0))continue
  tryOne(x)
 }
 // Steering correction is applied after action generation and before scoring.
 // Button candidates keep their verified launch geometry, while movement rows
 // receive the braking direction required by the current boundary envelope.
 applyBoundarySteering(s,moves)
 if(incoming)annotateContact(s,[...moves,...shots])
 for(const z of moves)evaluate(s,z,base,pilot.history)
 for(const z of shots)evaluate(s,z,base,pilot.history)
 attachHorizon(s,[...moves,...shots],base)
 if(incoming){
  for(const z of [...moves,...shots]){
   if(!Array.isArray(z.payoff))continue
   const direct=z.contact?.mode==='header'||z.contact?.mode==='volley'||z.contact?.mode==='one-touch'
   const utility=z.contact?.aerial&&direct&&z.contact.canContinue?1:0
   z.contactUtility=utility
   z.payoff.push(utility)
  }
 }
 // Avoid loops only on dominance. A return that opens a new exit survives.
 const alternatives=moves.filter(x=>x.safe&&!x.cycle)
 for(const z of moves){
  z.dominated=alternatives.some(q=>q!==z&&q.payoff.every((v,j)=>v>=z.payoff[j])&&
   ((z.cycle&&q.net>=z.net)||(z.key==='C'&&q.key==='B'&&z.receiver===q.receiver&&q.time<=z.time)))
 }
 choose(shots).sort((a,b)=>shotRank(a)-shotRank(b)||a.regret-b.regret||b.frameGap-a.frameGap)
 const legal=moves.filter(z=>z.safe&&!z.dominated)
 const rest=moves.filter(z=>!legal.includes(z))
 const actions=[...shots,...choose(legal),...choose(rest)]
 if(!actions.length){
  pilot.intent=null
  return {actions:[],guided:false,tactic:'wait',declined:'no-feasible-action',
   intent:{phase:'wait',why:'Không có ứng viên'},rejected,audit,contested,tried,
   checks:incoming?checks:null,baseValue:base,
   finishing:{terminal:false,viable:0,quality:'closed'},
   strategy:{visited:0,depth:0,roots:0,history:pilot.history.map(x=>x.id),
    outlets:s.outlets.map(x=>({id:x.id,at:x.at,free:x.free}))}}
 }
 const preferred=quick?prioritize(actions,goal,s):null
 // Do not let alignment hysteresis resurrect a blocked or dominated pass.
 const intent=pilot.pick(f,actions,quick)
 const winner=actions[0]
 const tactic=winner.shot?'finish':winner.intercept?'receive':!winner.key?
  winner.progress>0?'drive':'evade':winner.progress>0?'advance':'recycle'
 const declined=!goal||preferred===winner?undefined:preferred?'aligning-previous':
  winner.shot?'finish-priority':contested?'contested':
  goal.family==='shot'?'no-verified-shot':
  goal.receiver!=null&&!actions.some(z=>z.receiver===goal.receiver&&z.safe)?'no-verified-receiver':'outside-frontier'
 return {actions,guided:!!preferred&&preferred===winner,tactic,declined,checks:incoming?checks:null,intent,rejected,audit,contested,tried,baseValue:base,
  finishing:{terminal:!!actions[0].shot,viable:shots.length,quality:shots[0]?.robust?'verified':shots.length?'nominal':'closed'},
  strategy:{visited:moves.filter(x=>x.follow).length,depth:2,roots:actions.length,history:pilot.history.map(x=>x.id),
   outlets:s.outlets.map(x=>({id:x.id,at:x.at,free:x.free}))}}
}
