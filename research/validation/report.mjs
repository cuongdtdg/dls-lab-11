import {load,save,stats} from './data.mjs'
const {files,summary}=load('corpus'),unique=files.filter(x=>!x.duplicateOf)
const sum=(a,f)=>a.reduce((n,x)=>n+f(x),0)
function pooled(key){
 const parts=Object.values(summary).map(o=>o[key]).filter(x=>x?.n)
 const n=sum(parts,x=>x.n)
 return {n,exact:sum(parts,x=>x.zero),mean:sum(parts,x=>x.mean*x.n)/n}
}
const out={corpus:{files:files.length,unique:unique.length,sha:new Set(unique.map(f=>f.sha256)).size,
 frames:sum(unique,f=>f.bytes/39200),pairs:sum(unique,f=>f.pairs),roots:sum(unique,f=>f.roots),
 gaps:sum(unique,f=>f.gaps),sameTick:sum(unique,f=>f.duplicates)},metrics:{}}
for(const key of Object.keys(summary.contact))if(!key.includes('auc'))out.metrics[key]=pooled(key)
const commands=load('commands-current').records
out.pre={}
for(const key of ['B','C']){
 const rs=commands.filter(x=>x.role==='own'&&x.key===key&&x.count===22)
 const valid=rs.filter(x=>x.current)
 out.pre[key]={total:rs.length,fired:rs.filter(x=>x.hit).length,common:valid.length,first:rs.filter(x=>x.oldFirst).length,
  dt:stats(valid.map(r=>r.current.dt)),dir:stats(valid.map(r=>r.current.dir)),oldDir:stats(valid.map(r=>r.old.dir)),
  wrongClip:sum(valid,x=>x.current.wrongClip),wrongCode:sum(valid,x=>x.current.wrongCode)}
}
const current=load('bench-current')
out.bench={}
for(const key of ['lab11','early','previous','static1','static','motion-only/bench-current','shallow','limited','current']){
 const r=load(key.includes('/')?key:'bench-'+key)
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
 if(!same(r.rows,current.rows))throw Error('paired frame mismatch')
 out.bench[key]={...r.latency,peakMiB:r.peakRSSKiB/1024,cpuMs:(r.cpu.user+r.cpu.system)/1000,
  throughput:r.rows.length*1000/r.elapsed,actionDiff:r.data.filter((x,i)=>!same(x.action,current.data[i].action)).length,
  rankingDiff:r.data.filter((x,i)=>x.digest!==current.data[i].digest).length}
 if(key==='lab11'){delete out.bench[key].actionDiff;delete out.bench[key].rankingDiff}
}
const events=load('events'),prior=load('events-before')
out.saveChanges=events.rows.filter((r,i)=>r.saveBranch!==prior.rows[i].saveBranch)
out.speedup=out.bench.static.mean/out.bench.current.mean
out.commandIdentical=JSON.stringify(load('commands-current'))===JSON.stringify(load('commands-8392cde'))
out.worker=[load('workers-2'),load('workers-4')]
save('results',out)
console.log(out.corpus,out.pre)
for(const [k,b] of Object.entries(out.bench))console.log(k,...[b.mean,b.p50,b.p95,b.peakMiB,b.cpuMs,b.throughput,b.actionDiff,b.rankingDiff].map(v=>v?.toFixed(2)))

