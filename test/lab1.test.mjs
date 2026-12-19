import test from 'node:test'
import assert from 'node:assert/strict'
import {Tape,tapes} from '../src/replay.mjs'
import {decide} from '../src/planner.mjs'
import {Pilot} from '../src/pilot.mjs'
import {recheck} from '../src/recheck.mjs'

const sample=[]
for(const name of tapes.filter(x=>['g6','j1','m2','w2'].includes(x))){
 const t=new Tape(name)
 for(let i=0;i<t.n;i+=Math.max(1,Math.floor(t.n/12))){
  const f=t.at(i)
  if(f.ok&&f.ground&&f.phase===1&&[12,22].includes(f.count))sample.push(f)
 }
 t.close()
}
test('Lab 1 decisions are repeatable and finite',()=>{
 for(const f of sample){
  const a=decide(f,{all:true,deep:false}),b=decide(f,{all:true,deep:false})
  assert.deepEqual([a.stage,a.best?.kind,a.best?.receiver,a.best?.key],[b.stage,b.best?.kind,b.best?.receiver,b.best?.key])
  assert(a.best&&Number.isFinite(a.best.deg))
  for(const z of a.choices){
   assert(Number.isFinite(z.deg))
   if(z.safe&&z.payoff)assert(z.payoff.every(Number.isFinite))
   if(z.secondary)assert(z.support&&Number.isFinite(z.second))
  }
 }
})
test('Lab 1 never rechecks an executable command into a different recipient silently',()=>{
 for(const f of sample){
  const p=decide(f,{all:true,deep:false}),z=p.best
  if(!z?.key||z.receiver==null)continue
  const r=recheck(f,z,z.deg)
  assert.equal(r.why,null)
  assert.equal(r.first,z.receiver)
 }
})
test('Pilot retains an intent only while its deadline remains valid',()=>{
 const p=new Pilot()
 const t=new Tape('g6'),f=t.at(t.find(2705));t.close()
 assert(f)
 p.observe(f,1)
 const z=decide(f,{all:true,deep:false,pilot:p}).best
 assert(z)
 const x=p.pick(f,[z])
 assert(x)
 assert.equal(p.intent?.id,f.selected)
 assert(p.intent.until>=f.tick)
 p.invalidate({basis:f.tick,key:z.key})
 assert.equal(p.intent,null)
})
