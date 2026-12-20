import {Q,step,pool} from '../engine/index.mjs'
import {options,context} from '../engine/options.mjs'
import {openingRisk} from '../engine/core/scratch/DLS27-contact-167/pad-risk.mjs'
import {correctPass,validatePass} from './passing.mjs'
import {loftRace} from './loft-pass.mjs'
import {correctShot,frame,launch,yawBudget} from './finishing.mjs'
export {goalMargin} from './finishing.mjs'
import {wrap} from '../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import {angle,dist,inside,clamp,reach,canAt,point} from './space.mjs'
import {threat,lines} from './territory.mjs'
const xy=b=>[b[0]/Q,b[1]/Q]
import {project} from './search.mjs'
export function carry(s,headings){
 const {me,sign}=s,actions=[],span=30,from=me.xy
 const current=angle([0,0],[me.p.vx,me.p.vy])
 const stick=Number.isFinite(s.f?.angle)&&s.f?.mag>0?s.f.angle*360/16384:current
 const t=Math.max(1,span-me.delay),r=Math.max(me.v,me.r[t]-.5)
 const base=[me.base[1]+me.drift[t]*me.base[3],me.base[2]+me.drift[t]*me.base[4]]
 for(const deg of new Set(headings??[current,...[0,30,-30,60,-60,90,-90,135,-135,180].map(x=>x+(sign<0?180:0))])){
  const rad=deg*Math.PI/180
  const to=[base[0]-Math.sin(rad)*r,base[1]+Math.cos(rad)*r]
  if(!inside(to))continue
  let m=391,alt=391,marker=null
  for(const tick of [10,20,30]){
   const pos=point(from,to,dist(from,to)*tick/span)
   for(const a of s.foes){
    const j=reach(a,...pos,true)-tick
    if(j<m){m=j;marker=a.id}
    alt=Math.min(alt,reach(a,...pos)-tick)
   }
  }
  const immediate=threat(s,to,span)
  const pulled=threat(s,to,span,true,marker)-immediate
  const steerAngle=Math.abs(((deg-stick+540)%360+360)%360-180)
  const turnTicks=Math.ceil(steerAngle*16384/(360*64))
  actions.push({kind:'Dẫn bóng',deg,to,time:span,when:span,margin:m,opening:alt,immediate,
    uncertain:alt<=0,lines:lines(s,from,to,span),marker,pulled,steerAngle,turnTicks,
    reason:m<=0?'Có thể bị chặn bởi #'+marker:'Thoát hướng kèm #'+marker})
 }
 return actions
}

// A command remains attached to its own flight, including failures.
export function probe(s,x,shift=0){
 return options(s.f,x,{lite:true,single:true,shift,shared:s.shared??=context(s.f)})[0]
}
export function delivery(s,x,incoming,o=probe(s,x)){
 const {f,me,sign}=s,origin=xy(o.origin),when=o.when
 const first=launch(o),shot=x.intended==='shot'
 if(!inside(origin))return {reject:'outside'}
 const hit=shot?frame(s,o):null
 if(shot&&!hit.ok)return {reject:o.kind!==2?'not-shot':'off-frame',retry:correctShot(x,o,hit)}
 if(!shot&&x.key==='A'&&o.kind===2)return {reject:'unexpected-shot'}
 const orders=s.orders??=new Map()
 if(!orders.has(when))orders.set(when,s.people.filter(a=>a.id!==me.id&&a.valid).map(a=>project(a,when)))
 const order=orders.get(when)
 const race=x.key==='C'&&!shot?loftRace(first,f.ground,order,when):null
 if(race?.reject)return {...race,retry:correctPass(x,origin,o.vel)}
 if(race?.trajectory.pressured)return {reject:'loft-contested',first:race.ally.id,
  trajectory:{...race.trajectory,at:race.ally.at,h:race.ally.h,first:race.ally.id},retry:correctPass(x,origin,o.vel)}
 const preview=race?.preview??[]
 let b=first,ally=null,enemy=null,early=null,flight=0,at=origin,tie=false
 if(race)({ally,tie}=race)
 else for(let j=1;j<=180;j++){
  b=step(b,f.ground);at=xy(b);flight=j
  const h=b[2]/Q
  if(j%4===1)preview.push([...at,h])
  if(!inside(at))break
  for(const a of order){
   if(h>Math.max(a.h,4119/Q)||shot&&!a.p.slot)continue
   if(a.own){
    if(shot||ally&&j>ally.j)continue
    if(canAt(a,...at,j,true)){
     if(ally)tie=true
     else ally={id:a.id,j,at,h}
    }
   }else{
    if(!early&&canAt(a,...at,j+when,false))early={id:a.id,j,at}
    if(!enemy&&canAt(a,...at,j,true))enemy={id:a.id,j,at}
   }
  }
  if(!shot&&ally&&(enemy&&early||j>=ally.j+30))break
 }
 if(!shot){
  const reject=validatePass(s,x,o,ally,origin,tie)
  if(reject)return {reject,first:ally?.id,assist:o.top,retry:correctPass(x,origin,o.vel)}
 }
 const pre=openingRisk(f,me.id,Math.min(55,when))
 const release=o.risk?.margin??391
 const opening=Math.min(pre?.warn?pre.due-when:391,incoming?
  Math.min(...s.foes.map(a=>reach(a,...origin,true)))-when:release)
 const family=incoming?pool(f,me.p,o.aim,o.vel,o.origin.concat(incoming.slice(3,6))).kind:null
 const prefix=incoming?({head:'Đánh đầu · ',volley:'Vô lê · ',acro:'Ngả người · '}[family]??'Một chạm · '):''
 const goalDistance=dist(origin,[0,57*sign])
 const common={...x,aim:o.aim,vel:o.vel,release,firstContact:ally?.id,origin,engine:o.kind,when,opening,assist:o.top,family,preview,
  goalDistance,nearGoal:goalDistance<=14}
 if(shot){
  const to=[hit.x,hit.y],keeper=o.gk
  const clearance=hit.gap
  const blocked=enemy?.j<=flight
  const margin=Math.min(opening,(enemy?.j??flight+1)-flight)
  // Score the fraction of the available goal cone with usable clearance.
  const freeWidth=clamp(clearance/.5,0,1)
  const miss=keeper?.chosen?keeper.chosen.miss/Q:null
  // The keeper's envelope is a possibility, not an observed save.
  const yaw=yawBudget(o,hit)
  const value=yaw.coverage*Math.sqrt(freeWidth)*Math.min(1,apertureScale(origin,sign))
  const reason=blocked?'Bị chắn #'+enemy.id:keeper?.possible?'Trong tầm cản':'Qua cửa dự kiến'
  return {...common,shot:true,kind:prefix+'Sút',time:when+flight,to,margin,yaw,height:hit.z,aimError:Math.abs(hit.x-x.aimPoint[0]),retry:correctShot(x,o,hit),
   immediate:value,uncertain:!!early||keeper?.possible,keeperGap:miss,frameGap:clearance,
   gk:keeper?.possible,narrow:keeper?.narrow,fast:(early?.j??flight+1)-flight,fastAt:early?.at,lossAt:enemy?.at??origin,reason}
 }
 const receiver=order.find(a=>a.id===ally.id),to=ally.at,time=when+ally.j
 
 const margin=race?.margin??((enemy?.j??flight+1)-ally.j),fast=race?.fast??((early?.j??flight+1)-ally.j)
 const cross=o.kind===6||x.intended==='cross'&&o.wing?.aim!=null
 if(race){
  const deep=Math.abs(origin[0])>6&&origin[1]*sign>29&&Math.abs(to[0])<Math.abs(origin[0])&&to[1]*sign>42
  const over=race.trajectory.over.length>0
  const reason=deep?'deep-cross':over?'over-marker':dist(origin,to)>=16?'long-flight':null
  if(!reason)return {reject:'loft-no-benefit',trajectory:race.trajectory}
  race.trajectory.reason=reason
 }
 const kind=cross?'Tạt':Math.abs(origin[0])>6&&origin[1]*sign>29&&Math.abs(to[0])<Math.abs(origin[0])&&x.key==='B'?'Căng ngang':
   x.key==='C'?'Chuyền bổng':x.intended==='run'?((to[1]-origin[1])*sign>0?'Chọc khe':'Chuyền lùi đón đà'):'Chuyền sệt'
 
 const turn=Math.abs(wrap(receiver.p.angle-Math.round(8192+angle(to,s.end)*16384/360)))
 const delay=receiver.delay+Math.ceil(turn/64)
 const immediate=threat(s,to,time)
 return {...common,kind:prefix+kind,to,receiver:ally.id,miss:x.aimPoint?dist(x.aimPoint,to):null,margin,fast,time,lines:lines(s,origin,to,when),
  trajectory:race?.trajectory,loftReason:race?.trajectory.reason,
  immediate,fastAt:early?.at,arrivalHeight:ally.h,turnTicks:delay,lossAt:opening<0?origin:enemy?.at??to,
  uncertain:fast<=0||x.target==null,
  reason:opening<0?'Áp lực trước nhả':margin<=0?'Đối thủ cắt tuyến':fast<=0?'Rủi ro đổi nhiệm vụ':'Đón trước đối thủ'}
}
function apertureScale(at,sign){
 const y=57-at[1]*sign
 return Math.atan2(8*y,y*y+at[0]*at[0]-16)/(Math.PI/2)
}
// The median absolute timing residual in the archived v010 incoming kicks
// is five ticks. These are two counterfactual samples, not a confidence interval.
export const jitter=5
export function timingTest(s,z,expired=()=>false){
 const tests=[]
 const early=Math.min(jitter,z.when-(z.n+17))
 if(early<=0)return {ok:false,why:'charge',tests}
 for(const shift of [-early,jitter]){
  if(expired())return {ok:false,why:'budget',tests}
  const o=probe(s,z,shift)
  const b=s.shared.path[o.when]
  const r=delivery(s,z,b,o)
  const why=r.reject??(r.opening<=0?'pressure':r.margin<=0||r.fast<=0?'cut':
    z.shot?r.narrow?'keeper':null:r.receiver!==z.receiver?'recipient':null)
  tests.push({shift,why,to:r.to,first:r.first??r.receiver,margin:r.margin,fast:r.fast,family:r.family})
  if(why)return {ok:false,why,tests}
 }
 return {ok:true,tests}
}
