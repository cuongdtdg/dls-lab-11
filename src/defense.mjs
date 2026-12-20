import {angle,dist,reach,point,inside,clamp,canAt} from './space.mjs'
import {forecast,threat,horizon} from './territory.mjs'
import {choose,project} from './search.mjs'

// Measured DOWN -> gesture 9, not a guaranteed engine deadline.
export const supportLead=13
export function supportPhase(f,since){
 const held=Number.isInteger(since)&&since<=f.tick
 const age=held?f.tick-since:0
 const active=f.head.readInt32LE(25776)===9
 return {age,held,phase:active?'confirmed':!held?'idle':age<=supportLead?'pending':'unconfirmed',
  wait:active?0:held&&age<=supportLead?supportLead-age:supportLead}
}
// Earliest interception on the queued path. Beyond the route horizon
// use the last known point only as a placement estimate.
function closeDown(a,path,wait){
 const q=wait?project(a,wait):a
 for(let t=wait;t<path.length;t++)
  if(canAt(q,...path[t],t-wait,!!wait))return t
 return Math.min(391,Math.max(path.length,wait+reach(q,...path.at(-1),!!wait)))
}

// Compare pressure against the identical cover without support. Do not
// count the same helper both on his original assignment and at the ball.
function pressureWindow(s,owner,since){
 const {me,f,sign}=s,goal=[0,-57*sign],support=supportPhase(f,since)
 const trace=Array.from({length:46},(_,j)=>forecast(owner,j))
 // Also cover the case where the carrier elects to keep running.
 // The stored route ends at 45. Beyond that, this is a scenario only.
 const end=trace.at(-1)
 for(let t=46;t<=horizon;t++)trace.push(point(end,goal,Math.min(dist(end,goal),owner.v*(t-45))))
 const pressure=closeDown(me,trace,0)
 const report=support.phase==='confirmed'?f.head.readInt8(25852):-1
 const friends=s.friends.filter(a=>a!==me&&a.p.slot&&a.valid)
 const candidates=friends.map(a=>({a,t:closeDown(a,trace,support.wait)})).sort((a,b)=>a.t-b.t)
 const help=candidates.find(q=>q.a.p.slot===report)??candidates[0]
 const second=help?.t??391,helper=help?.a
 const supportBlock=!helper||!me.p.slot?'helper-unavailable':
  second>=horizon?'helper-too-late':support.phase==='unconfirmed'?'helper-unconfirmed':null
 const pressBlock=!me.p.slot||pressure>17?'pressure-too-late':null
 return {supportBlock,pressBlock,trace,pressure,support,second,helper,report,friends,goal}
}
// Shared root constraints, evaluated independently on each worker's snapshot.
// A simulated successor cannot inherit the measured helper response time.
export function defenseLimits(s,owner,since){
 const {pressBlock,supportBlock,pressure,second}=pressureWindow(s,owner,since)
 return {pressBlock,supportBlock,pressure,second}
}
export function defend(s,owner,since,pilot,goalHint){
 const {me,f}=s
 const {pressBlock,supportBlock,trace,pressure,support,second,helper,report,friends,goal}=pressureWindow(s,owner,since)
 const from=trace[15],gap=Math.min(dist(from,goal)/2,.5+15*owner.v)
 const screen=point(from,goal,gap)
 const threats=[{id:owner.id,kind:'trục sút',to:point(from,goal,Math.min(dist(from,goal),owner.v*30)),launch:30,time:30}]
 threats.push({id:owner.id,kind:'đường dẫn',to:trace[horizon],launch:horizon,time:horizon,run:true})
 for(const q of s.foes){
  if(!q.valid||!q.p.slot||q===owner)continue
  const to=forecast(q,45)
  if(!inside(to))continue
  threats.push({id:q.id,kind:'đường chuyền',to,launch:17,time:17+Math.ceil(dist(from,to)/.25)})
 }
 for(const x of threats){
  x.value=threat(s,x.to,x.time,false,me.id)*horizon/(horizon+x.time)
  x.path=[1,2,3,4,5].map(j=>{
   const t=x.run?horizon*j/5:x.id===owner.id?6*j:17+(x.time-17)*j/5
   const at=x.run?trace[t]:point(from,x.to,dist(from,x.to)*j/5)
   const blockers=friends.filter(a=>dist(forecast(a,t),at)<=.5)
   return {at,t,covered:blockers.length>0,remain:blockers.some(a=>a!==helper||t<support.wait)}
  })
 }
 threats.sort((a,b)=>b.value-a.value)
 const vacated=threats.filter(x=>x.path.some(p=>p.covered)&&!x.path.some(p=>p.remain)).map(x=>x.id)
 const actions=[]
 function row(to,mark,mode){
  const press=mode==='press',secondary=mode==='support'
  const eta=reach(me,...to),tackle=press?pressure:secondary?second:391
  const payoff=threats.map(x=>{
   let residual=1
   for(const p of x.path){
    if(secondary?p.remain:p.covered)return 0
    const t=clamp(Math.floor(p.t-me.delay),0,390)
    const start=[me.base[1]+me.drift[t]*me.base[3],me.base[2]+me.drift[t]*me.base[4]]
    const pos=point(start,to,Math.min(dist(start,to),Math.max(0,me.r[t]-.5)))
    const miss=dist(pos,p.at)
    residual=Math.min(residual,clamp((miss-.5)/Math.max(.5,me.v*x.launch),0,1))
   }
   // Being there too late gives no credit. Earlier pressure removes a
   // fraction of the carrier's time to act, never guarantees a turnover.
   return -x.value*residual*clamp(tackle/x.launch,0,1)
  })
  const dx=to[0]-me.base[1]-me.drift[15]*me.base[3],dy=to[1]-me.base[2]-me.drift[15]*me.base[4]
  const amount=press?1:clamp(Math.hypot(dx,dy)/Math.max(.5,me.r[15]-.5),.13,1)
  return {kind:press?'Áp sát':secondary?'Bọc lót':'Chặn cửa',key:press?'B':null,secondary,mode,
   deg:press?angle(me.xy,to):angle([0,0],[dx,dy]),amount,to,marker:mark.id,support,pressure,second,
   helper:secondary?helper.id:null,helperSource:secondary?(report===helper.p.slot?'reported-slot':'estimated'):null,
   exposed:secondary?vacated:[],payoff,screen,gap,time:eta,margin:mark.time-eta,safe:eta<=mark.time,uncertain:true,
   reason:press?'Tới người cầm trước nhịp chuyền':(secondary?'Gọi hỗ trợ và che ':'Che ')+mark.kind+' #'+mark.id}
 }
 for(const x of threats){
  const through=point(from,x.to,Math.min(gap,dist(from,x.to)))
  const target=point(screen,through,Math.min(gap,dist(screen,through)))
  const to=inside(target)?target:screen
  const cover=row(to,x,'cover')
  actions.push(cover)
  if(!supportBlock){
   const aux=row(to,x,'support')
   aux.benefit=aux.payoff.map((p,i)=>p-cover.payoff[i])
   if(aux.benefit.some(b=>b>0)&&Math.min(...aux.payoff)>=Math.min(...cover.payoff))actions.push(aux)
  }
 }
 if(!pressBlock)actions.push(row(trace[pressure],threats.find(q=>q.id===owner.id&&!q.run),'press'))
 choose(actions)
 const total=z=>z.payoff.reduce((a,b)=>a+b,0)
 actions.sort((a,b)=>a.regret-b.regret||b.floor-a.floor||total(b)-total(a))
 const best=actions[0],prev=pilot.press
 if(prev&&prev.owner===owner.id&&prev.id===me.id){
  const i=actions.findIndex(q=>q.mode===prev.mode&&q.marker===prev.marker&&q.regret<=best.regret&&q.floor>=best.floor&&total(q)>=total(best))
  if(i>0)actions.unshift(...actions.splice(i,1))
 }
 // Recompute the threat, helper cost and steering on this frame. Never
 // translate ordinary cover into a gesture or switch the named marker.
 let guided=false,declined
 if(goalHint&&['press','cover'].includes(goalHint.family)){
  const mode=goalHint.family==='press'?'press':goalHint.support?'support':'cover'
  const i=actions.findIndex(a=>a.mode===mode&&a.marker===goalHint.marker&&
    a.floor>=actions[0].floor&&a.safe)
  if(i>=0){actions.unshift(...actions.splice(i,1));guided=true}
  else{
   const same=actions.filter(a=>a.mode===mode&&a.marker===goalHint.marker)
   declined=mode==='support'&&supportBlock?supportBlock:mode==='press'&&pressBlock?pressBlock:
    !same.length?'no-matching-defense':!same.some(a=>a.safe)?'mark-too-late':'coverage-loss'
  }
 }
 const z=actions[0]
 pilot.press={mode:z.mode,marker:z.marker,owner:owner.id,id:me.id}
 return {actions,guided,declined,tactic:z.mode,threats:threats.map(({path,...x})=>x),intent:{phase:z.mode,why:z.reason}}
}
