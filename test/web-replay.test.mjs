import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'

test('replay-only app serves both modes, the field and separate strategy telemetry',
 {timeout:12000},async t=>{
 const child=spawn(process.execPath,['server.mjs','--replay'],{
  cwd:new URL('../',import.meta.url),env:{...process.env,PORT:'0',LAB_DEMO:'1'},
  windowsHide:true,stdio:['ignore','pipe','inherit']})
 const exit=once(child,'exit')
 t.after(async()=>{if(child.exitCode==null)child.kill();await exit})
 const [line]=await Promise.race([once(child.stdout,'data'),exit.then(()=>[Buffer.from('')])])
 const origin=line.toString().trim().split(' ').at(-1)
 assert(origin.startsWith('http://127.0.0.1:'))
 const get=async path=>{
  const res=await fetch(origin+path,{signal:AbortSignal.timeout(5000)})
  assert.equal(res.status,200)
  return res.json()
 }
 const list=await get('/list')
 assert.equal(list.demo,true)
 assert.deepEqual(list.planners,['legacy','incremental'])
 const page=await (await fetch(origin)).text()
 assert.match(page,/value="incremental" selected/)
 const frame='/frame?name=g6&tick=2374&h=30&planner='
 const modern=await get(frame+'incremental')
 const baseline=await get(frame+'legacy')
 assert.equal(modern.tick,baseline.tick)
 assert.equal(modern.map.horizon,30)
 assert.equal(modern.plan.planner,'incremental')
 assert.equal(modern.plan.advisor.mode,'incremental')
 assert(['fast','replanned'].includes(modern.plan.source))
 assert.equal(modern.plan.best.kind,modern.plan.choices[0].kind)
 assert.equal(baseline.plan.advisor,undefined)
})
