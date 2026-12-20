import fs from 'node:fs'
import {save,stats,inc,roots} from './data.mjs'
import {model} from './revisions.mjs'
import {snapshot,adjacent,readQueues,Q} from '../../engine/index.mjs'
import {event} from '../../engine/frames.mjs'
import {S} from '../../src/replay.mjs'
import {heading} from '../../engine/core/scratch/DLS27-forecast-167/engine.mjs'
import {degError} from '../../engine/core/scratch/DLS27-contact-167/model.mjs'
const rows=JSON.parse(fs.readFileSync(roots.contact+'chain-rows.json'))
const m=await model(process.argv[2]??'current')
const records=[]
for(const [name,items] of Object.entries(Object.groupBy(rows,x=>x.name))){
 const raw=fs.readFileSync(roots.contact+name+'.raw'),index=new Map()
 for(let offset=8;offset<raw.length;offset+=S){
  const tick=raw.readInt32LE(offset)
  if(!index.has(tick))index.set(tick,offset)
 }
 function frame(t){
  const j=index.get(t)
  return j===undefined?null:snapshot(raw.subarray(j,j+S-8))
 }
 for(const {id,t,kind,role,plan} of items){
  // options[0] was logged at command issue. Never pass the recorded
  // opening, resulting kick, actual delay or future orientation to search.
  const {key,n,deg}=plan.options[0],f=frame(t),s=m.initialState(f)
  const act={actor:id,family:({A:'shot',B:'groundPass',C:'loftPass'})[key],key,n,deg}
  const predicted=s?m.transitionAction(s,act):[]
  function describe(b){
   const l=b.state.lastKick
   return {event:b.response.label,at:b.response.duration,scenario:b.scenario,opening:b.state.formation?.opening-t||undefined,
    launch:l&&{actor:l.actor,dt:l.tick-t,code:l.release.code,v:l.release.ball.slice(3,6),clip:l.release.clip}}
  }
  const details=predicted.map(describe)
  const row={name,t,id,kind,role,key,n,deg,count:f.count,blocked:s?.blocked,details}
  // A CONTROL boundary during the original charge is a new decision,
  // not proof of a miss. Follow only an actual residual queue, with
  // the original target power. Never start a second press or pick by truth.
  let b=predicted[0]
  for(let h=0;h<2&&b&&!b.state.lastKick&&b.state.selected===id&&b.state.controlReady;h++){
   const queued=m.generateActions(b.state).find(a=>a.family==='queued'&&a.key===key&&a.n===n)
   if(!queued)break
   b=m.transitionAction(b.state,queued)[0]
   if(b)(row.continuation??=[]).push(describe(b))
  }
  let prev=f
  for(let j=1;j<=100;j++){
   const g=frame(t+j)
   if(!g||!adjacent(prev,g)){row.gap=j;break}
   const q=readQueues(g)[key],p=g.players[id]
   if(q.held)row.press??=j
   if(q.left)row.armed??=j
   if(p.c(0x961)>0&&p.anim!==f.players[id].anim&&p.c(0x960)>=0){
    if(!row.schedule)row.schedule=[j,p.anim,p.c(0x961)]
   }
   if(event(prev,g)&&g.who===id&&[1,2,3,5,6,7].includes(g.code)){
    row.hit={dt:j,code:g.code,v:g.xyz.slice(0,3),clip:p.anim}
    break
   }
   prev=g
  }
  const pred=row.continuation?.at(-1)?.launch??details[0]?.launch
  if(row.hit){
   const y=row.hit,measure=(v,dt,code,clip)=>({dt:Math.abs(dt-y.dt),
    dir:degError(heading(...v),heading(...y.v)),speed:Math.abs(Math.hypot(...v)-Math.hypot(...y.v))/Q,
    wrongCode:Number(code!==y.code),wrongClip:Number(clip!==y.clip)})
   const base=plan.options[0]
   row.old=measure(base.vel,base.when,base.kind,base.clip)
   if(pred?.actor===id)row.current=measure(pred.v,pred.dt,pred.code,pred.clip)
   row.any=details.some(d=>d.launch?.actor===id)
   row.oldFirst=details[0]?.launch?.actor===id
  }
  records.push(row)
 }
}
function report(rs){
 const events={},joint=rs.filter(x=>x.current)
 for(const r of rs)inc(events,r.details[0]?.event??'rejected')
 const o={total:rs.length,hit:rs.filter(x=>x.hit).length,missing:rs.filter(x=>x.gap).length,
  any:rs.filter(x=>x.any).length,common:joint.length,events,press:stats(rs.filter(x=>x.press).map(x=>x.press))}
 for(const tag of ['old','current'])for(const k of ['dt','dir','speed','wrongCode','wrongClip'])
  o[tag+'/'+k]=stats(joint.map(x=>x[tag][k]))
 return o
}
const summary={}
for(const [k,rs] of Object.entries(Object.groupBy(records,x=>x.role==='receiver'&&x.kind!=='base'?'changed':x.role==='receiver'?'oneTouch':'own-'+x.key))){
 summary[k]=report(rs)
 const {total,hit,missing,any,common,events}=summary[k]
 console.log(k,{total,hit,missing,any,common,events})
}
save('commands-'+(process.argv[2]??'current'),{records,summary})

