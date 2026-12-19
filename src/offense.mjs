import {step,Q} from '../engine/index.mjs'
import {carry,delivery,probe,timingTest} from './attack.mjs'
import {angle,dist,point,reach,clamp} from './space.mjs'
import {strength,loftContext} from './passing.mjs'
import {shotSeeds,stressShot,delta} from './finishing.mjs'
import {outlets,evaluate,valueAt} from './opportunity.mjs'
import {choose} from './search.mjs'
import {applyBoundarySteering} from './kinematics-11.mjs'
import {annotateContact} from './contact-11.mjs'
import {attachHorizon} from './horizon-11.mjs'

// Fixed quotas instead of letting CPU scheduling decide which class is
// fully tested. The incumbent is always re-probed in addition to the quota.
function* requests(s,pilot){
 const {f,me,base}=s,p=me.p,i=pilot.intent
 if(i?.key&&f.tick<=i.until)yield {key:i.key,n:i.n,deg:i.deg,aimPoint:i.aimPoint,
  intended:i.intended,target:i.target,retested:true}
 const shots=shotSeeds(s,base)
 const origin=p.has?[(p.x+16*p.vx)/Q,(p.y+16*p.vy)/Q]:base
 const ms=s.outlets,goal=pilot.target(me.id)
 const previous=pilot.history.findLast(q=>q.id!==me.id)
 const first=ms.find(m=>m.id===goal?.id),near=ms.toSorted((a,b)=>a.len-b.len)[0]
 const third=ms.find(m=>m.id!==previous?.id&&m!==ms[0])
 const list=[...new Set([first,ms[0],third,near,...ms].filter(Boolean))]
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
export function attack(s,incoming,chase,pilot){
 const {f,me}=s,p=me.p
 let ball=f.ball
 if(incoming)for(let i=0;i<p.eta;i++)ball=step(ball,f.ground)
 s.base=incoming?ball.slice(0,2).map(x=>x/Q):me.xy
 const base=valueAt(s,s.base),gap=keep=>Math.min(...s.foes.map(a=>reach(a,...s.base,keep)))-p.eta
 const moves=incoming?[{...chase,kind:'Khống chế',to:s.base,time:p.eta,when:p.eta,
  margin:gap(true),opening:gap(false),immediate:base}]:carry(s)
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
   stressShot(s,z,x=>probe(s,x),()=>false)
   if(!z.robust&&(!z.nearGoal||incoming))return reject(req,'fragile-frame')
   if(z.gk&&(z.stress.every(x=>x.core)||z.yaw.reserve<0&&!z.nearGoal))return reject(req,'keeper-envelope')
   z.safe=true;z.terminal=true;z.objective='Dứt điểm'
   z.slack=[z.margin,z.fast]
   z.payoff=[z.immediate,z.gk?0:z.immediate]
   z.reason=z.gk?'Có thể bị thủ môn cản':'Qua khung trong mô hình'
   shots.push(z)
  }else moves.push(z)
 }
 if(!contested)for(const x of requests(s,pilot)){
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
 const intent=pilot.pick(f,actions)
 return {actions,checks:incoming?checks:null,intent,rejected,audit,contested,tried,baseValue:base,
  finishing:{terminal:!!actions[0].shot,viable:shots.length,quality:shots[0]?.robust?'verified':shots.length?'nominal':'closed'},
  strategy:{visited:moves.filter(x=>x.follow).length,depth:2,roots:actions.length,history:pilot.history.map(x=>x.id),
   outlets:s.outlets.map(x=>({id:x.id,at:x.at,free:x.free}))}}
}
