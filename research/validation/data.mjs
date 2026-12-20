import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {snapshot,adjacent,step,Q,readQueues,transition,arrivalNow} from '../../engine/index.mjs'
import {event} from '../../engine/frames.mjs'
import {S} from '../../src/replay.mjs'
import {frameAt} from '../../src/capture.mjs'
import {initialState,observationIssue,stateValue} from '../../src/decision-core-14.mjs'
import {forecastPose,react,race,fork} from '../../src/forward-state-14.mjs'
import {groups} from '../../engine/core/scratch/DLS27-contact-167/load.mjs'

export const dir=new URL('./',import.meta.url)
export const roots={contact:'../scratch/DLS27-contact-167/',lab1:'../dls-lab-1/evidence/',lab11:'evidence/'}
export function save(name,o){fs.writeFileSync(new URL(name+'.json',dir),JSON.stringify(o,null,1)+'\n')}
export const load=name=>JSON.parse(fs.readFileSync(new URL(name+'.json',dir)))
export const pathOf=({pool,file})=>roots[pool]+file
export function read(row){
 const fd=fs.openSync(pathOf(row),'r')
 try{return snapshot(frameAt(fd,row.i))}finally{fs.closeSync(fd)}
}
export function stats(xs){
 const a=xs.slice().sort((a,b)=>a-b)
 if(!a.every(Number.isFinite))throw Error('non-finite')
 const q=p=>a[Math.ceil(a.length*p)-1]
 return a.length?{n:a.length,mean:a.reduce((x,y)=>x+y,0)/a.length,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1),zero:a.filter(x=>x===0).length}:{n:0}
}
export const inc=(o,k)=>o[k]=(o[k]??0)+1
const norm=(a,b)=>Math.hypot(...a.slice(0,3).map((v,i)=>v-b[i]))/Q
const own=f=>f.owners.length>1?'duel':!f.owners.length?'free':f.players[f.owners[0]].team===f.players[f.selected].team?'ours':'opponent'
const horizons=[1,5,15,30,60]
function audit(pool,file,bins,selected){
 const fd=fs.openSync(roots[pool]+file,'r'),bytes=fs.fstatSync(fd).size
 const sha=createHash('sha256'),info={pool,file,bytes,issues:{},types:{},pairs:0,gaps:0,duplicates:0,roots:0}
 const out=(k,v)=>{(bins[k]??=[]).push(v)}
 let last=null,run=[],next=0,activeLock=null
 const buf=Buffer.alloc(S*64)
 try{
 for(let offset=0;offset<bytes;){
  const n=fs.readSync(fd,buf,0,Math.min(buf.length,bytes-offset),offset)
  if(!n||n%S)throw Error(file+' incomplete')
  sha.update(buf.subarray(0,n))
  for(let j=0;j<n;j+=S){
   const i=(offset+j)/S
   const f=snapshot(Buffer.from(buf.subarray(j+8,j+S)))
   const issue=observationIssue(f)
   if(issue){inc(info.issues,issue);run=[];last=null;activeLock=null;continue}
   if(last?.tick===f.tick){info.duplicates++;continue}
   if(last&&!adjacent(last,f)){info.gaps++;run=[];activeLock=null}
   else if(last){
    info.pairs++
    const q=readQueues(f),pred=transition(readQueues(last),q,f.angle).queues
    for(const k of 'ABC')if(q[k].held||q[k].left||q[k].released||pred[k].left)
     out('packet/'+k,Number(['power','left','age'].some(x=>q[k][x]!==pred[k][x])))
   }
   const role=own(f),tick=f.tick
   inc(info.types,role)
   const launch=last&&adjacent(last,f)&&event(last,f)
   if(activeLock){
    if(launch&&f.who===activeLock.id){
     const {due,r}=activeLock
     out('locked/tick',Math.abs(tick-due))
     out('locked/velocity',norm(r.ball.slice(3),f.xyz))
     out('locked/origin',norm(r.ball,f.ball))
     out('locked/recordMismatch',Number(f.xyz.some((v,j)=>v!==f.ball[3+j])))
     out('locked/code',Number(r.code!==f.code))
     activeLock=null
    }else if(tick>activeLock.due){out('locked/unmatched',1);activeLock=null}
   }
   if(!activeLock){
    const p=f.players.find(p=>p.active&&groups[p.anim]==='KICK'&&p.c(0x961)>0&&p.c(0x961)<=55)
    if(p){
     const lock=initialState(f).players[p.id].lock
     if(lock?.release){activeLock={id:p.id,due:lock.due,r:lock.release};out('locked/starts',1)}
    }
   }
   if(i>=next&&f.count===22){
    next=i+61
    const s=initialState(f),ranks=s.owner==null?race(s):[],p=fork(s)
    if(s.controlReady)react(p,ranks)
    const legacy=s.owner==null?arrivalNow(f)?.ranks?.[0]:null
    const clean=s.controlReady&&!s.players[s.selected].lock&&!Object.values(s.queues).some(q=>q.left||q.held)
    if(clean&&role!=='duel')selected.push({pool,file,i,tick,role,sign:s.sign,selected:f.selected})
    const value=clean&&role==='ours'?stateValue(s):null
    run.push({f,s,p,role,b:f.ball,ranks,legacy,unchanged:true,free:role==='free',until:null,value})
    info.roots++
   }
   for(const a of run){
    const k=tick-a.f.tick
    if(!k)continue
    const team=a.f.players[a.f.selected].team
    a.b=step(a.b,a.f.ground)
    a.free&&=!launch&&role==='free'
    if(a.value&&launch&&f.code===2&&f.players[f.who]?.team===team)a.shot=true
    if(a.value&&k===60){
     const tag=a.shot?'shot':'other'
     out('value/'+tag,a.value.upper)
     out('position/'+tag,a.s.sign*a.f.ball[1]/Q)
    }
    a.unchanged&&=role===a.role&&f.owners[0]===a.f.owners[0]
    if(a.role==='free'&&!a.until&&(launch||f.owners.length===1)){
     a.until=k
     const id=launch?f.who:f.owners[0]
     for(const [name,pick] of [['model',a.ranks[0]],['legacy',a.legacy]]){
      out('next/'+name+'/miss',Number(id!==pick?.id))
      if(id===pick?.id)out('next/'+name+'/dt',Math.abs(pick.k-k))
     }
    }
    if(!horizons.includes(k))continue
    if(a.role==='free'){
     out('free/all/'+k,norm(a.b,f.ball))
     if(a.free){
      out('free/uninterrupted/'+k,norm(a.b,f.ball))
      out('free/fullVector/'+k,Number(a.b.some((x,i)=>x!==f.ball[i])))
     }
    }
    if(a.s.owner!=null&&a.unchanged){
     const o=a.s.owner,x=a.f.players[o],y=f.players[o]
     out('carry/offset/'+k,norm([y.x+a.f.ball[0]-x.x,y.y+a.f.ball[1]-x.y,4119],f.ball))
    }
    if(!a.s.controlReady)continue
    for(const p of a.s.players){
     if(!p.active||p.id===a.s.selected)continue
     const y=f.players[p.id],q=a.p.players[p.id],type=p.slot===0?'keeper':p.team===team?'ally':'rival'
     const error=r=>Math.hypot(r.x-y.x,r.y-y.y)/Q
     const plain=forecastPose(p,k),reacted=forecastPose(q,k)
     const prefix=type+'/'+k+'/'
     out(prefix+'linear',error({x:p.x+k*p.vx,y:p.y+k*p.vy}))
     out(prefix+'retained',error(plain))
     out(prefix+'reaction',error(reacted))
     out(prefix+'taskMiss',Number(q.task!==y.task))
     out(prefix+'oldTaskMiss',Number(p.task!==y.task))
     if(k===30&&p.slot)out('split/'+(a.unchanged?'same':'changed')+'/'+q.role,error(reacted)-error(plain))
    }
   }
   run=run.filter(a=>tick-a.f.tick<60)
   last=f
  }
  offset+=n
 }
 }finally{fs.closeSync(fd)}
 info.sha256=sha.digest('hex')
 return info
}
if(process.argv[1]?.endsWith('data.mjs')){
 const files=[],selected=[],summary={},seen=new Map()
 for(const [pool,path] of Object.entries(roots)){
  const bins={}
  for(const file of fs.readdirSync(path).filter(x=>/^(?:[a-z]\d+|live-\d+)\.raw$/.test(x)).sort()){
   if(seen.has(file)){
    const hash=createHash('sha256')
    for await(const b of fs.createReadStream(path+file))hash.update(b)
    if(hash.digest('hex')===seen.get(file).sha256){
     files.push({pool,file,duplicateOf:seen.get(file).pool});continue
    }
   }
   const row=audit(pool,file,bins,selected)
   seen.set(file,row)
   files.push(row);console.log(file,row.pairs,row.roots,row.issues)
  }
  summary[pool]=Object.fromEntries(Object.entries(bins).map(([k,v])=>[k,stats(v)]))
  for(const name of ['value','position']){
   const yes=bins[name+'/shot']??[],no=bins[name+'/other']??[]
   summary[pool][name+'/auc']=yes.reduce((a,y)=>a+no.reduce((b,x)=>b+(y>x?1:y===x?.5:0),0),0)/(yes.length*no.length)
  }
 }
 save('corpus',{files,summary,selected})
}

