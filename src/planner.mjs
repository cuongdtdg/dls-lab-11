import {Pilot} from './pilot.mjs'
import {readQueues,schedule,arrivalNow,step,Q} from '../engine/index.mjs'
import {groups} from '../engine/core/scratch/DLS27-contact-167/load.mjs'
import {build,angle,control,aperture} from './space.mjs'
import {prepare} from './territory.mjs'
import {attack} from './offense.mjs'
import {defend} from './defense.mjs'
import {projectField} from './field.mjs'
import {applyBoundarySteering} from './kinematics-11.mjs'
export const modes=['A','B','C']
export function pathOf(b,g,n=180){
 const out=[b]
 for(let i=0;i<n;i++){
  b=step(b,g);out.push(b)
  if(Math.abs(b[1])>=57*Q||Math.abs(b[0])>=38*Q)break
 }
 return out
}
const trace=path=>path.filter((_,j)=>j%4===0||j===path.length-1).map(x=>x.slice(0,3).map(y=>y/Q))
const pos=b=>[b[0]/Q,b[1]/Q]
// Keep the winner and present the best representative of each family first.
export function alternatives(rows){
 const seen=new Set(),top=[],rest=[]
 for(const z of rows){
  if(seen.has(z.kind))rest.push(z)
  else {seen.add(z.kind);top.push(z)}
 }
 return [...top,...rest].slice(0,6)
}
export function decide(f,{all=false,pilot=new Pilot(),epoch=0,supportSince,now=()=>performance.now()}={}){
 const start=now()
 if(!f.ok||!f.ground||f.phase!==1||f.tier!=='contact'||![12,22].includes(f.count)||f.owners.length>1){pilot.reset();return {stage:'wait',tick:f.tick,choices:[]}}
 pilot.observe(f,epoch)
 const s=build(f),p=s.me.p,queues=readQueues(f),owner=s.people.find(a=>a.p.has)
 const opened=s.people.filter(a=>a.scheduled).map(a=>schedule(f,a.p)).filter(Boolean)
 const locked=opened.find(q=>q.group==='KICK'&&q.id===p.id),launch=opened.find(q=>q.release)
 const pending=modes.find(k=>queues[k].left||queues[k].held)
 const ball=trace(pathOf(launch?.release?.ball??f.ball,f.ground,100))
 const arrivals=arrivalNow(f),a=arrivals?.ranks.find(x=>x.id===p.id)
 const run=a?pos(a.xy):pos(f.ball),incoming=!owner&&p.task===4&&p.eta>0&&p.eta<390&&f.att
 const chase={intercept:true,kind:'Đón bóng',deg:angle(s.me.xy,run),to:run,eta:a?.k,margin:control(s,run).margin,value:aperture(run,s.sign),reason:'Tới điểm tiếp cận',safe:true}
 let meta={},stage,choices=[],cut=false,fieldInfo=null
 if(!f.att&&owner&&!owner.own){
  stage='defend';meta=defend(prepare(s),owner,supportSince,pilot);choices=meta.actions
 }else if(locked||pending&&f.att){
  stage=locked?'locked':'pending'
  const aim=pending?queues[pending].aim:p.s(0x966)
  choices=[{...chase,intercept:false,kind:locked?'Đã mở KICK':'Đang chuẩn bị',deg:aim<0?chase.deg:aim*360/16384-180,reason:'Giữ hướng, chờ phản hồi'}]
 }else if(f.att&&(p.has||incoming&&p.eta>=18&&p.eta<=105)){
  stage=p.has?'carry':'incoming'
  meta=attack(prepare(s),!p.has,chase,pilot)
  choices=meta.actions
 }else{stage='loose';choices=[chase]}
 if(stage==='loose'||stage==='defend')applyBoundarySteering(s,choices)
 if(stage!=='carry'&&stage!=='incoming')pilot.intent=null
 if(stage!=='defend')pilot.press=null
 const {rows,...info}=projectField(choices,s)
 fieldInfo={...info,contested:meta.contested,rejected:meta.rejected,rows:all?rows:undefined}
 const best=choices[0]
 return {from:s.me.xy,checks:meta.checks,strategy:meta.strategy,finishing:meta.finishing,
  intent:meta.intent??{phase:stage,why:best.reason},audit:meta.audit,field:fieldInfo,threats:meta.threats,
  baseValue:meta.baseValue,tried:meta.tried,tick:f.tick,id:f.selected,att:f.att,
  owner:f.owners[0]??null,stage,choices:all?choices:alternatives(choices),best,
  group:groups[p.anim],pending,queues,ball,sign:s.sign,cut,ms:now()-start,ready:!!best,
  schedules:opened.map(q=>({id:q.id,group:q.group,due:q.due,risk:q.risk.any})),arrival:arrivals?.ranks.slice(0,5)}
}
