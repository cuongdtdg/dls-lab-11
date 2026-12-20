import fs from 'node:fs'
import {load,save,stats,inc,roots} from './data.mjs'
import {snapshot,adjacent,Q,keeper} from '../../engine/index.mjs'
import {withObservedSpin} from '../../engine/release.mjs'
import {event} from '../../engine/frames.mjs'
import {S} from '../../src/replay.mjs'
import {initialState,controlAt} from '../../src/decision-core-14.mjs'
import {race} from '../../src/forward-state-14.mjs'
import {simulateResponse} from '../../src/forward-events-14.mjs'
import {groups} from '../../engine/core/scratch/DLS27-contact-167/load.mjs'

const rows=[]
const validCodes=[1,2,3,5,6,7]
for(const {file,pool,duplicateOf} of load('corpus').files){
 if(duplicateOf)continue
 const raw=fs.readFileSync(roots[pool]+file)
 function at(i){
  const j=S*i+8
  return j<raw.length?snapshot(raw.subarray(j,j+S-8)):null
 }
 let last,prior
 for(let i=0;i<raw.length/S;i++){
  const f=at(i)
  if(last&&last.tick===f.tick)continue
  prior=last;last=f
  if(!adjacent(prior,f)||!event(prior,f)||!validCodes.includes(f.code)||!f.players[f.who]?.active)continue
  const s=initialState(f),p=initialState(prior)
  if(!s||!p)continue
  const id=f.who,y=f.players[id],gk=y.team?0:11
  const r={pool,file,i,t:f.tick,count:f.count,id,code:f.code}
  const lock=p.players[id].lock,l=lock?.release
  if(l&&lock.due===f.tick){
   r.lock=true
   const err=v=>Math.hypot(...v.map((x,i)=>x-f.xyz[i]))
   r.velError=err(l.velocity)
   r.oracleSpinError=err(withObservedSpin(l,f.xyz[5]))
   if(p.controlReady){
    const keeperState=p.players[gk]
    r.active=keeperState.mode===14&&keeperState.delay>0
    // Force only the last tick of the observed lock. This is a resolver
    // diagnostic; it is not a pre-button forecast or the recorded action.
    const b=simulateResponse(p,{actor:p.selected,family:'wait',duration:1},{id:'observed'})
    r.resolution=b[0]?.response.label
    r.released=b.some(z=>z.state.lastKick?.actor===id&&z.state.lastKick.tick===f.tick)
    r.saveBranch=b.some(z=>z.response.label==='keeper-intervention')
    r.activeAt=b.find(z=>z.response.save?.basis==='observed-dive')?.response.save.j
   }
  }
  r.keeper=keeper(f,id,f.ball).possible
  let prev=f
  const forecasts=[]
  for(let j=i;j<raw.length/S;j++){
   const g=j===i?f:at(j),k=g.tick-f.tick
   if(k>150)break
   if(j!==i){
    if(k<0)break
    if(g.tick===prev.tick)continue
    if(!adjacent(prev,g)){r.gap=true;break}
    if(groups[g.players[gk].anim]==='GKSAVE')r.save=true
    if(event(prev,g)){r.next=g.who;r.dt=k;r.gkTouch=g.who===gk;break}
   }
   if([0,5,15,30].includes(k)&&!g.owners.length){
    const u=k===0?s:initialState(g)
    if(u){
     u.flight={source:id,separated:Math.hypot(g.players[id].x-g.ball[0],g.players[id].y-g.ball[1])>16384,offside:[]}
     const ranks=race(u),a=ranks[0]
     if(a){
      const pc=controlAt(u,{at:a.point.slice(0,2).map(v=>v/Q),time:a.k,height:a.point[2]/Q})
      forecasts.push({k,id:a.id,eta:a.k,team:a.id<11?0:1,control:pc.classification,
       edge:pc.lower>0?u.team:pc.upper<0?1-u.team:null,
       redirect:ranks.filter(x=>x.redirect!=null).sort((a,b)=>a.redirect-b.redirect||a.id-b.id)[0]?.id})
     }
    }
   }
   prev=g
  }
  r.forecasts=forecasts
  rows.push(r)
 }
}
const summary={}
for(const [name,all] of Object.entries(Object.groupBy(rows,x=>x.count===22?'match':'training'))){
 const covered=all.filter(r=>r.next!=null)
 const locks=all.filter(r=>r.lock)
 const labels={}
 for(const x of locks)inc(labels,x.resolution??'blocked')
 const result=summary[name]={n:all.length,covered:covered.length,locks:locks.length,labels,
  released:locks.filter(x=>x.released).length,vel:stats(locks.map(x=>x.velError)),oracle:stats(locks.map(x=>x.oracleSpinError))}
 for(const k of [0,5,15,30]){
  const pairs=covered.map(x=>[x,x.forecasts.find(a=>a.k===k)]).filter(([x,a])=>a&&x.dt>30&&x.forecasts.length===4)
  const count=fn=>pairs.filter(([x,a])=>fn(x,a)).length
  result[k]={n:pairs.length,hit:count((x,a)=>x.next===a.id),redirect:count((x,a)=>x.next===a.redirect),
   dt:stats(pairs.filter(([x,a])=>x.next===a.id).map(([x,a])=>Math.abs(a.k+a.eta-x.dt))),
   edges:count((x,a)=>a.edge!=null),right:count((x,a)=>a.edge===Math.floor(x.next/11))}
 }
 for(const method of ['keeper','saveBranch']){
  const q=covered.filter(x=>x.code===2&&(method==='keeper'||x.released))
  result[method]={n:q.length,touch:q.filter(x=>x.gkTouch).length,predicted:q.filter(x=>x[method]).length,
   both:q.filter(x=>x[method]&&x.gkTouch).length,anim:q.filter(x=>x.save).length}
 }
}
save('events',{summary,rows})
console.log(JSON.stringify(summary))

