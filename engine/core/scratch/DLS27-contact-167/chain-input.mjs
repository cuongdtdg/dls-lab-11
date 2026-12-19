// Queue for normal open play. Input flags are the accepted edges, not device events.
// No model of aborted frames, post-contact clearing or replacement by a new player.
import {packet} from './flow-model.mjs'
const keys=[...'ABC']
export function readQueues(f){return Object.fromEntries(keys.map(k=>[k,packet(f,k)]))}
export function transition(prev,input,angle=-1,clock=true){
 const out={}
 for(const key of keys){
  const edge=input[key]??{},held=+!!edge.held,pressed=+!!edge.pressed,released=+!!edge.released
  let {power,left,age,aim}=prev[key]
  if(clock){
   if(left){left--;age=(age+1)&255;if(angle!==-1)aim=angle;if(!left)power=0}
   else age=0
  }
  if(held){
   if(pressed){
    if(left)left=0
    else {power=1;aim=angle}
   }else if(power){
    if(clock)power++
    if(angle!==-1)aim=angle
    if(power>=30){power=30;left=105}
   }
  }else if(released){
   if(power&&!left&&clock){left=105;if(angle!==-1)aim=angle}
   else if(power&&!left)power=0
  }else if(!left)power=0
  out[key]={held,power,pressed,released,left,age,aim}
 }
 const winner=keys.find(k=>out[k].held)
 if(winner)for(const key of keys)if(key!==winner)Object.assign(out[key],{held:0,power:0,pressed:0,left:0})
 return {queues:out,max:Math.max(...keys.map(k=>out[k].power))}
}
// Pure forward simulation of a specified sequence of accepted input changes.
export function sequence(q,inputs){
 return inputs.map(x=>{const z=transition(q,x.edges,x.angle,x.clock);q=z.queues;return z})
}
