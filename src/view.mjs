import {Q,readQueues} from '../engine/index.mjs'
import {groups} from '../engine/core/scratch/DLS27-contact-167/load.mjs'
import {prepare} from './territory.mjs'
import {pitch} from './opportunity.mjs'
import {build} from './space.mjs'
export function view(f,plan,h=0){
 const valid=f.ok&&f.phase===1&&!!f.ground&&[12,22].includes(f.count)
 const map=valid?pitch(prepare(build(f)),h):null
 return {tick:f.tick,att:f.att,count:f.count,phase:f.phase,sel:f.selected,owners:f.owners,
  me:f.players[f.selected]?.team??0,sign:f.sign[f.players[f.selected]?.team]||1,
  input:{angle:f.angle<0?null:f.angle*360/16384,mag:f.mag/16384,mask:f.mask,power:f.power,q:readQueues(f)},
  players:f.players.filter(p=>p.active).map(p=>({id:p.id,team:p.team,x:p.x/Q,y:p.y/Q,vx:p.vx/Q,vy:p.vy/Q,heading:p.angle,
   task:p.task,eta:p.eta,energy:p.energy,clip:p.anim,group:groups[p.anim],left:p.c(0x961),run:p.run})),
  ball:f.ball.slice(0,6).map(x=>x/Q),plan,map}
}
