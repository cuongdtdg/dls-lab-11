import {plan,command,degError} from './model.mjs'
import {next} from './prior-next.mjs'
import {groups} from './load.mjs'
import {cross,direction} from './prior-cross.mjs'
import {classify} from './prior-kind.mjs'
import {step} from '../../dls-lab/src/physics.mjs'
import {inCone,pass,liftB,heading,wrap} from '../DLS27-forecast-167/engine.mjs'
import {tables} from '../DLS27-field-167/read.mjs'
const Q=32768,T=Math.trunc
export const toDeg=(dx,dy)=>Math.atan2(-dx,dy)*180/Math.PI
export function packet(f,key){
 const u=f.head.subarray(25608+112),o=20+8*'ABC'.indexOf(key)
 return {held:u[o],power:u[o+1],pressed:u[o+2],released:u[o+3],left:u[o+4],age:u[o+5],aim:u.readInt16LE(o+6)}
}
export function anticipate(f,id,key,n,deg){
 const p=f.players[id],sign=f.sign[p.team],a=command(deg)
 const moving=!p.has
 const wait=moving?Math.min(145,Math.max(1,p.eta)):n+21
 const eta=moving?Math.max(wait,16):wait
 let point=f.ball
 for(let i=0;i<eta;i++)point=step(point,f.ground)
 const projected=moving?point.slice(0,3):[p.x+p.vx*Math.min(16,eta),p.y+p.vy*Math.min(16,eta),point[2]]
 const pred=next(f,id,key,n,deg),m=pred.v.m
 const check=cross(f,id,a,projected)
 const special=inCone(projected,a,sign)&&Math.hypot(Math.max(0,Math.abs(projected[0])-4*Q),projected[1]-57*Q*sign)<40*Q
 let assisted=null
 if(key==='B'){
  const ctrl=pass(f,id,projected,a,liftB(n),2,{tables:tables(f)})
  assisted={id:ctrl.id,angle:ctrl.angle}
 }
 const enable=!!check&&!special&&!(assisted?.id!=null)
 const choice=enable?check.aim:assisted?.angle??m.theta
 const launch=pred.v.ball.slice(),v=Math.hypot(launch[3],launch[4])
 launch.splice(0,5,...projected,T(v*Math.sin(choice*Math.PI/8192)),T(-v*Math.cos(choice*Math.PI/8192)))
 const over=f.players.filter(q=>q.active&&q.team!==p.team&&q.eta>=0).sort((x,y)=>x.eta-y.eta)[0]
 return {a,sign,selected:f.selected,has:p.has,owners:f.owners,mode:p.mode,clip:groups[p.anim],angle:p.angle,turn:degError(p.angle,a),run:p.run,speed:Math.hypot(p.vx,p.vy),mag:f.mag,att:f.att,
   origin:f.ball.slice(0,3),incoming:f.ball[9],task:p.task,eta:p.eta,opponent:over?.id,oppEta:over?.eta,
   projected,assist:assisted,check,special,choice,base:m.theta,caseCross:enable,code:classify(f,id,launch).code,launch:launch.slice(3,6),
   risk:pred.v.risk,top:pred.zero.ids.slice(0,5),gk:pred.v.extra.gk?.narrow,
   direct:moving&&p.task===4&&p.eta>=n+17&&p.eta<=n+105&&(!over||over.eta>=p.eta),h:eta}
}
