import http from 'node:http'
import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {Tape,tapes} from './src/replay.mjs'
import {snapshot} from './engine/index.mjs'
import {view} from './src/view.mjs'
import {decide} from './src/planner.mjs'
import {issueGoal} from './src/strategy-gate.mjs'
import {Runner} from './src/runner.mjs'
import {controlIdentity} from './src/control-core.mjs'
if(process.argv.includes('--replay'))process.env.LAB_DEMO='1'
const port=Number(process.env.PORT||(process.env.LAB_DEMO==='1'?5091:5090))
let host
const token=randomBytes(20).toString('hex'),file=x=>new URL('./evidence/'+x,import.meta.url)
const data=new Map()
const replayRunners=new Map()
let liveChild=null
const files=new Map(['index.html','app.js','style.css'].map(x=>['/'+x,fs.readFileSync(new URL('./web/'+x,import.meta.url))]))
const status=()=>{
 const key=fs.existsSync(file('session.lock'))?fs.readFileSync(file('session.lock'),'utf8'):''
 return /^\d+$/.test(key)?key:null
}
const server=http.createServer((req,res)=>{
 const send=(o,code=200)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(o))}
 try{
  if(req.headers.host!==host)return send({},403)
  const url=new URL(req.url,'http://'+host),p=url.pathname==='/'?'/index.html':url.pathname,q=url.searchParams
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
  if(req.method==='POST'&&p==='/stop'&&req.headers['x-session']===token&&req.headers.origin==='http://'+host){
   const id=status()
   if(id)fs.writeFileSync(file('stop-'+id),'manual')
   return send({ok:!!id})
  }
  if(req.method==='POST'&&p==='/start'&&req.headers['x-session']===token&&req.headers.origin==='http://'+host){
   if(process.env.LAB_DEMO==='1')return send({ok:false,error:'Chế độ xem replay'},403)
   if(status())return send({ok:false,error:'Đang có phiên tự chơi'})
   const mode=q.get('mode')==='training'?'training':'offline22'
   const planner=q.get('planner')==='incremental'?'incremental':'legacy'
   const seconds=Math.min(900,Math.max(30,Number(q.get('seconds')||300)))
   liveChild=spawn(process.execPath,['live.mjs',mode,String(Math.trunc(seconds)),'play',planner],{cwd:new URL('./',import.meta.url),windowsHide:true,stdio:'ignore'})
   liveChild.once('exit',()=>{liveChild=null})
   return send({ok:true,mode,planner,seconds})
  }
  if(req.method!=='GET')return send({},403)
  if(files.has(p)){
   res.setHeader('Content-Type',({'js':'text/javascript','html':'text/html','css':'text/css'})[p.split('.').at(-1)]+'; charset=utf-8')
   return res.end(files.get(p))
  }
  if(p==='/list')return send({tapes,planners:['legacy','incremental'],token,demo:process.env.LAB_DEMO==='1',session:status(),saved:fs.existsSync(file('latest.json'))})
  if(p==='/live'){
   if(!fs.existsSync(file('latest.json')))return send({session:status()})
   const a=JSON.parse(fs.readFileSync(file('latest.json')))
   const session=status()
   if(session&&session!==String(a.live.session))return send({session})
   return send({...a,session,connected:!!session&&Date.now()-a.live.at<1500})
  }
  if(p==='/frame'){
   const name=q.get('name')
   if(!tapes.includes(name))return send({},404)
   if(!data.has(name))data.set(name,new Tape(name))
   const t=data.get(name)
   let i=q.has('tick')?t.find(Number(q.get('tick'))):Number(q.get('i'))
   if(i<0)i=0
   const planner=q.get('planner')==='incremental'?'incremental':'legacy'
   if(planner==='incremental'){
    // Replay shows same-observation guidance, not a live timing measurement.
    const b=t.bytes(i),f=snapshot(b)
    let pair=replayRunners.get(name)
    if(!pair||i!==pair.index+1)pair={slow:new Runner(),fast:new Runner()}
    pair.index=i
    replayRunners.set(name,pair)
    const input={b,at:performance.now(),identity:controlIdentity(f),epoch:0,index:i,generation:0}
    const strategy=pair.slow.consume({...input,planner}).plan
    const goal=issueGoal(strategy,0)
    const {plan}=pair.fast.consume({...input,guidedMode:true,goal})
    plan.advisor=strategy.advisor
    return send({...view(f,plan,q.get('h')==='30'?30:0),i,n:t.n,name,planner})
   }
   const f=t.at(i),plan=decide(f,{budget:Infinity})
   return send({...view(f,plan,q.get('h')==='30'?30:0),i,n:t.n,name,planner})
  }
  return send({},404)
 }catch(e){send({error:e.message},400)}
})
server.listen(port,'127.0.0.1',()=>{
 host='127.0.0.1:'+server.address().port
 console.log('DLS Lab 1.8 · http://'+host)
 if(process.argv.includes('--open'))spawn('explorer.exe',['http://'+host],{windowsHide:true,detached:true,stdio:'ignore'}).unref()
})


