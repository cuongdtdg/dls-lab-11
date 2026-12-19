import {sequence,readQueues} from './chain-input.mjs'
import {compare,quick} from './chain-model.mjs'
import {command,degError} from './model.mjs'
import {forecast} from './air-model.mjs'
import {heading} from '../DLS27-forecast-167/engine.mjs'
// A program describes the intended sequence of input edges assuming nominal one-tick acceptance.
// This is independent of the capture code. It never consults a later frame.
export function program(kind,deg){
 const repeat=['repeat','reTap','replace','cancel','cancelB'].includes(kind)
 const key=['replace','cancelB'].includes(kind)?'B':'A',second=kind==='reTap'?13:16
 const path=[]
 for(let j=1;j<=27;j++){
  let edges={}
  if(j>=2&&j<=8)edges.A={held:true,pressed:j===2}
  if(j===9)edges.A={released:true}
  if(repeat&&j>=second){
   if(kind.startsWith('cancel')&&j>=20)edges={}
   else if(j===27)edges[key]={released:true}
   else edges[key]={held:true,pressed:j===second}
  }
  const aim=deg+(kind==='steer'&&j>=16?55:0)
  path.push({edges,angle:command(aim)})
 }
 return path
}
export function predictChain(f,id,kind,deg){
 const p=f.players[id],trace=sequence(readQueues(f),program(kind,deg))
 const final=trace.at(-1).queues
 const key=[...'BCA'].find(k=>final[k].left>0)
 const alt=key&&{key,deg:deg+(kind==='steer'?55:0),n:final[key].power}
 const pred=alt&&forecast(f,id,key,alt.n,alt.deg,'fly')
 const finish=kind==='lateB'||kind==='lateTurn'?'conditional':key?'kick':'unarmed'
 return {kind,finish,alt,eta:p.eta,task:p.task,expected:pred?.expected,aim:pred?.aim,vel:pred?.vel,first:pred?.next,
  states:[9,16,20,27].map(j=>{const q=trace[j-1].queues;return [j,q.A.power,q.A.left,q.B.power,q.B.left]})}
}
export function branches(f,id,deg){
 return ['base','repeat','replace','steer','cancel'].map(kind=>predictChain(f,id,kind,deg))
}
