import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {cpus} from 'node:os'
import {model,sample} from './revisions.mjs'
import {decide} from '../../src/planner.mjs'
import {read,save,load,stats,inc} from './data.mjs'
import {createHash} from 'node:crypto'
const options={
 lab11:['lab11',{}],early:['ff1a3d1',{maxDepth:1,maxCandidates:6}],previous:['29160c0',{maxDepth:1,maxCandidates:6}],
 static1:['8392cde',{maxDepth:1,maxCandidates:6}],static:['8392cde',{}],current:['current',{}],
 limited:['current',{maxTransitions:32}],shallow:['current',{maxDepth:1,maxCandidates:6}]
}
const rows=sample(load('corpus').selected),frames=rows.map(read)
const key=a=>a?[a.family??a.kind,a.key,a.n,a.deg,a.receiver,a.support,a.arrive]:null
async function run(name){
 const [rev,config]=options[name],m=rev==='lab11'?null:await model(rev)
 function one(i){
  const f=frames[i],t=performance.now()
  const p=m?m.planFrame(f,config):decide(f,{all:true})
  const ms=performance.now()-t
  const a=m?p.policy?.action:p.best
  const digest=createHash('sha256').update(JSON.stringify([key(a),p.policy?.alternatives?.map(b=>[key(b.action),b.value,b.regret,b.bands])])).digest('hex').slice(0,16)
  return {i,ms,action:key(a),digest,stage:p.stage,nodes:p.explored,calls:p.budget?.calls,ticks:p.budget?.worldTicks,
   lower:p.policy?.value.lower,upper:p.policy?.value.upper,regret:p.policy?.regret}
 }
 for(let i=0;i<6;i++)one(i)
 if(!isMainThread){
  parentPort.on('message',i=>parentPort.postMessage(one(i)))
  parentPort.postMessage('ready')
  return
 }
 const before=process.cpuUsage(),start=performance.now(),data=frames.map((_,i)=>one(i))
 const elapsed=performance.now()-start,cpu=process.cpuUsage(before)
 const latency=stats(data.map(x=>x.ms)),kinds={}
 for(const x of data)inc(kinds,x.action?.[0]??'none')
 const result={name,rev,config,rows,data,elapsed,cpu,latency,kinds,peakRSSKiB:process.resourceUsage().maxRSS,
  node:process.version,cpuModel:cpus()[0].model}
 console.log(name,latency,kinds)
 save('bench-'+name,result)
}
async function parallel(count){
 const workers=Array.from({length:count},()=>new Worker(new URL(import.meta.url),{workerData:'current'}))
 await Promise.all(workers.map(w=>new Promise((ok,fail)=>{w.once('error',fail);w.once('message',ok)})))
 const ref=load('bench-current'),start=performance.now(),before=process.cpuUsage()
 let next=0,done=0
 const results=[]
 await Promise.all(workers.map(w=>new Promise((ok,fail)=>{
  w.on('error',fail)
  function dispatch(){
   if(next>=rows.length)return ok()
   w.postMessage(next++)
  }
  w.on('message',x=>{results[x.i]=x;done++;dispatch()});dispatch()
 })))
 const elapsed=performance.now()-start,cpu=process.cpuUsage(before)
 const result={count,done,elapsed,cpu,framesPerSecond:done*1000/elapsed,
  mismatches:results.filter((x,i)=>x.digest!==ref.data[i].digest).length,peakRSSKiB:process.resourceUsage().maxRSS,
  latency:stats(results.map(x=>x.ms))}
 console.log(result)
 save('workers-'+count,result)
 await Promise.all(workers.map(w=>w.terminate()))
}
if(isMainThread){
 const arg=process.argv[2]
 if(arg.startsWith('workers'))await parallel(+arg.slice(7))
 else await run(arg)
}else await run(workerData)

