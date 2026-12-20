import {sample} from './revisions.mjs'
import {load,read,save,inc} from './data.mjs'
import {planFrame,forwardAction,generateActions} from '../../src/decision-core-14.mjs'
const {selected}=load('corpus'),main=sample(selected).filter(r=>r.role==='ours')
const xs=selected.filter(x=>x.role==='ours'&&!main.some(p=>x.file===p.file&&Math.abs(x.i-p.i)<120))
const cases=main.concat(Array.from({length:18},(_,i)=>xs[Math.floor((i+.5)*xs.length/18)]))
const pass=a=>['groundPass','loftPass'].includes(a.family)
const rows=[]
for(const frame of cases){
 const f=read(frame),p=planFrame(f),alts=p.policy.alternatives
 const options=generateActions(p.root).filter(pass)
 const row={frame,proposed:options.length,clean:options.filter(a=>a.proposal.open).length,
  chosen:p.policy.action.family,chosenValue:p.policy.value,chosenRegret:p.policy.regret,passes:[]}
 for(const a of alts.filter(x=>pass(x.action))){
  const z=forwardAction(f,a.action)
  if(!z.branches)throw Error(z.reason)
  const events={},intercept=z.branches.some(b=>b.alternative?.lower)
  for(const b of z.branches)inc(events,b.response.label)
  row.passes.push({receiver:a.action.receiver,key:a.action.key,regret:a.regret,value:a.value,
   binding:a.binding,clean:a.action.proposal.open,intercept,events,oneStep:z.oneStep,
   reachesRelease:z.branches.some(b=>!!b.state.lastKick)})
 }
 rows.push(row)
}
const tally={}
for(const r of rows)inc(tally,r.chosen)
const passes=rows.flatMap(r=>r.passes)
const summary={tally,n:rows.length,havePass:rows.filter(r=>r.passes.length).length,
 cleanExists:rows.filter(r=>r.clean).length,cleanExpanded:rows.filter(r=>r.passes.some(p=>p.clean)).length,
 passes:passes.length,released:passes.filter(x=>x.reachesRelease).length,
 exposed:passes.filter(x=>x.intercept).length,
 upside:rows.filter(r=>r.passes.some(p=>p.value.upper>r.chosenValue.upper)).length,
 lostOnFloor:rows.filter(r=>r.passes.some(p=>p.value.upper>r.chosenValue.upper&&p.value.lower<r.chosenValue.lower)).length}
console.log(summary)
save('strategy',{summary,rows})

