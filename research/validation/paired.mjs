import {model} from './revisions.mjs'
import {load,read,save,inc} from './data.mjs'
const baseline=await model('8392cde'),m=await model('current')
const panel=load('bench-static').rows
const reserve=[]
for(const role of ['ours','opponent','free']){
 const xs=load('corpus').selected.filter(x=>x.role===role&&!panel.some(p=>x.file===p.file&&Math.abs(x.i-p.i)<120))
 for(let j=0;j<18;j++)reserve.push(xs[Math.floor((j+.5)*xs.length/18)])
}
const audit={}
for(const [key,rows] of Object.entries({panel,reserve})){
 const tally={},examples=[]
 for(const row of rows){
  const f=read(row)
  for(const [name,planner] of [['baseline',baseline],['final',m]]){
   const config={maxDepth:1,maxCandidates:6}
   const p=planner.planFrame(f,config).policy
   const other=planner.forwardAction(f,p.action,config)
   const reason=other.reason??(JSON.stringify(p.bands)===JSON.stringify(other.bands)?'match':'different-bands')
   inc(tally,name+'/'+reason)
   if(reason!=='match')examples.push({row,name,reason,action:p.action.family})
  }
 }
 audit[key]={tally,examples}
 console.log(key,tally)
}
save('paired',audit)

