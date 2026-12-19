import fs from 'node:fs'
import {Tape} from '../src/replay.mjs'
import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import {controlIdentity} from '../src/control-core.mjs'
import assert from 'node:assert/strict'
const archived=JSON.parse(fs.readFileSync('../dls-lab-011/evidence/states.json')).rows
const groups=Object.groupBy(archived.filter(r=>['carry','final','incoming'].includes(r.group)),r=>r.name)
// Consecutive windows. Every measured frame is excluded from the 435-frame
// sample, but the surrounding possessions can be correlated with that sample.
const windows=[]
for(const [name,rs] of Object.entries(groups)){
 const t=new Tape(name),seen=new Set(rs.map(x=>x.i))
 const chosen=[]
 for(const group of ['carry','incoming']){
  const x=rs.find(x=>x.group===group&&chosen.every(q=>Math.abs(q.i-x.i)>90))
  if(!x)continue
  chosen.push(x)
  const ids=[]
  for(let i=Math.max(0,x.i-10);i<Math.min(t.n,x.i+45);i++){
   const f=t.at(i)
   if(!f.ok||!f.ground||f.phase!==1||f.count!==22)continue
   ids.push({b:t.bytes(i),tick:f.tick,i,score:!seen.has(i),identity:controlIdentity(f)})
  }
  windows.push({name,ids})
 }
 t.close()
}
const routes=true
async function simulate(v){
 const file=v==='before'?'../../dls-lab-011/src/worker.mjs':'../src/worker.mjs'
 const wk=new Worker(new URL(file,import.meta.url))
 const rows=[]
 let epoch=0
 try{
  for(const {name,ids} of windows){
   epoch++
   for(const x of ids){
    const reply=once(wk,'message'),at=performance.now()
    wk.postMessage({epoch,b:x.b,identity:x.identity,at,show:x.i%6===0})
    const [{plan:p,error}]=await reply
    const ms=performance.now()-at
    if(error)throw Error(error)
    assert.equal(p.tick,x.tick)
    assert.equal(p.advisor?.fault,undefined)
    if(!x.score||!['carry','incoming'].includes(p.stage))continue
    const z=p.best
    if(z.target!=null)assert.equal(z.receiver,z.target)
    if(z.assist!=null)assert.equal(z.receiver,z.assist)
    rows.push({name,epoch,deg:z.deg,id:p.id,retained:p.intent?.retained,at:x.i,i:x.i,tick:x.tick,stage:p.stage,kind:z.kind,cut:p.cut,ms,age:p.advisor?.age,
     ...(routes?{shot:!!z.shot,key:z.key,change:p.campaign?.change,status:p.campaign?.status,reason:p.campaign?.reason}:{}),
     pass:z.receiver!=null,receiver:z.receiver,guide:z.guided,safe:z.safe,follow:z.follow?.kind,
     length:1+(z.chain?.length??(z.follow?1:0)),planned:p.strategy?.planned,depth:p.strategy?.deep,history:p.strategy?.history,
     progress:z.receiver!=null?(z.to[1]-z.origin[1])*p.sign:null})
   }
  }
 }finally{await wk.terminate()}
 return rows
}
const results={}
for(const version of ['before','lab1']){
 const rows=await simulate(version)
 const report={}
 for(const [stage,a] of Object.entries(Object.groupBy(rows,x=>x.stage))){
  const times=a.map(x=>x.ms).sort((a,b)=>a-b)
  const pairs=a.slice(1).map((y,i)=>[a[i],y]).filter(([x,y])=>x.epoch===y.epoch&&x.tick+1===y.tick&&x.id===y.id)
  const p=q=>+times[Math.ceil(q*times.length)-1].toFixed(3)
  report[stage]={frames:a.length,p50:p(.5),p95:p(.95),p99:p(.99),slow:a.filter(x=>x.ms>55).length,
   paired:pairs.length,swing:pairs.filter(([x,y])=>Math.abs(((x.deg-y.deg+900)%360)-180)>=60).length,
   pass:a.filter(x=>x.pass).length,shot:a.filter(x=>x.shot).length,
   negative:a.filter(x=>x.progress<0).length,retain:a.filter(x=>x.retained).length,
   switches:pairs.filter(([x,y])=>x.key!==y.key||x.receiver!==y.receiver).length}
 }
 results[version]={report,rows}
 console.log(version,report)
}
assert.deepEqual(...Object.values(results).map(r=>r.rows.map(x=>[x.name,x.i])))
fs.writeFileSync('evidence/stream.json',JSON.stringify(results,null,1))
