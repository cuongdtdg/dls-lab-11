import fs from 'node:fs'
import assert from 'node:assert/strict'
import {Tape} from '../src/replay.mjs'
import {decide as before} from '../../dls-lab-011/src/planner.mjs'
import {decide} from '../src/planner.mjs'
import {recheck} from '../src/recheck.mjs'
import {view} from '../src/view.mjs'
const read=x=>JSON.parse(fs.readFileSync('../dls-lab-011/evidence/'+x+'.json')).rows
const states=read('states'),fin=read('finish011')
const attack=states.filter(q=>['carry','incoming','final'].includes(q.group))
const defs=states.filter(q=>q.group==='defend')
const selected=[...new Map([...attack,...defs,...fin.filter((x,i)=>x.count===22||i%8===0)].map(x=>[x.name+'/'+x.i,x])).values()]
const rows=[],stats={}
const inc=(s,k)=>s[k]=(s[k]??0)+1
const id=z=>[z.kind,z.key,z.n,z.receiver,z.deg]
for(const [name,rs] of Object.entries(Object.groupBy(selected,r=>r.name))){
 const t=new Tape(name)
 for(const r of rs){
  const f=t.at(r.i),row={name,i:r.i,tick:f.tick,count:f.count}
  for(const [version,fn] of [['before',before],['lab1',decide]]){
   const p=fn(f,{all:true,deep:false,budget:Infinity}),z=p.best
   const v=stats[f.count+'/'+version+'/'+p.stage]??={}
   inc(v,'n')
   if(!z)continue
   if(version==='lab1'){
    assert.deepEqual(id(decide(f).best),id(z))
    assert(p.choices.every(q=>Number.isFinite(q.deg)&&(!q.payoff||q.payoff.every(Number.isFinite))))
    if(z.secondary)assert(z.benefit.some(x=>x>0)&&z.second<105)
    if(p.stage==='defend')assert(!(z.key&&z.secondary))
    if(rows.length%16===0)assert(view(f,p).map.values.every(a=>a.every(x=>x==null||Number.isFinite(x))))
   }
   const choice=row[version]={action:id(z),ms:p.ms,progress:z.progress,when:z.when,turn:z.turnTicks,margin:z.margin,
    time:z.time,next:z.follow?.kind,slack:z.slack,second:z.second,blocked:p.field.rejected}
   inc(v,z.shot?'shot':z.secondary?'support':z.key??'motion')
   if(z.receiver!=null||z.shot){
    if(z.receiver!=null){
     if(z.progress<0)inc(v,'back')
     if(z.lines>0)inc(v,'beyond')
     if(z.turnTicks>Math.min(...z.slack))inc(v,'turnWithoutFlight')
     if(Math.max(0,z.turnTicks-z.time+z.when)>Math.min(...z.slack))inc(v,'turnWithFlight')
    }
    const errors=choice.errors=[[0,0],[-2,-1],[2,-1],[-2,1],[2,1]].map(([d,n])=>
     recheck(f,{...z,n:z.n+n},z.deg+d).why)
    if(errors.every(x=>!x))inc(v,z.shot?'shotAll':'passAll')
    if(version==='lab1'){
     assert.equal(errors[0],null)
     assert(z.safe)
     if(p.stage==='incoming')assert(z.latest>=p.tick&&z.timing?.length===2)
    }
   }
  }
  rows.push(row)
 }
 t.close()
}
fs.writeFileSync('evidence/compare.json',JSON.stringify({stats,rows},null,1))
console.log(stats)
