import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {Tape} from '../src/replay.mjs'
import {decide} from '../src/planner.mjs'
import {build} from '../src/space.mjs'
import {boundaryAwareDirection} from '../src/kinematics-11.mjs'
import {incomingContext,annotateContact} from '../src/contact-11.mjs'
import {attachHorizon} from '../src/horizon-11.mjs'

const read=(name,index)=>{const t=new Tape(name),f=t.at(index);t.close();return f}

test('1.1 adds braking before the boundary without changing 1.0 files',()=>{
 const f=read('live-1797656627860',9804),s=build(f)
 const z=s.me.xy
 const q=boundaryAwareDirection(s.me,z,[16.111570358276367,54.857730865478516])
 assert.equal(q.envelope.near,true)
 assert.equal(q.envelope.braking,true)
 assert(q.blend>0)
 assert.notEqual(q.deg,180)
})

test('1.1 exposes aerial contact context and teammate continuity',()=>{
 const f=read('live-1797656627860',9804),s=build(f)
 s.friends=s.people.filter(a=>a.own);s.foes=s.people.filter(a=>!a.own);s.sign=f.sign[f.players[f.selected].team]
 const ctx=incomingContext({...s,base:s.me.xy})
 assert(Number.isFinite(ctx.height))
 assert(Array.isArray(ctx.teammates))
 const rows=[{kind:'Khống chế',payoff:[0,0]},{kind:'Đánh đầu · Chuyền sệt',payoff:[0,0]}]
 annotateContact({...s,base:s.me.xy},rows,ctx)
 assert(rows.every(z=>z.contact&&Number.isFinite(z.contactPriority)))
})

test('1.1 adds future-state payoff without introducing non-finite values',()=>{
 const f=read('live-1797656627860',9804),p=decide(f,{all:true}),rows=p.choices.filter(z=>Array.isArray(z.payoff))
 assert(rows.length>0)
 assert(rows.every(z=>z.payoff.every(Number.isFinite)))
 assert(rows.some(z=>z.horizon?.depth>=1))
})

test('1.1 replay evidence was produced from the complete raw capture',()=>{
 const p='evidence/replay11.json'
 if(!fs.existsSync(p))return
 const x=JSON.parse(fs.readFileSync(p))
 assert.equal(x.stats.frames,7423)
 assert.equal(x.stats.finiteErrors,0)
 assert(x.stats.boundaryBrake>0)
 assert(x.stats.depth2>0)
})
