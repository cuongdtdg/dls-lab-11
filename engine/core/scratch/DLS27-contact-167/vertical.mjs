import {sin,spaceNow} from '../DLS27-field-167/predict.mjs'
import {free} from '../DLS27-forecast-167/engine.mjs'
import {capped,dispersion} from '../DLS27-forecast-167/contact.mjs'
import {plan} from './model.mjs'
import {loft} from './flight.mjs'
const T=Math.trunc
// Reuse the original forecast intact, including the assumed contact point.
// Change only the angle in the vertical plane after building the base vector.
export function elevation(f,id,key,n,deg){
 const x=plan(f,id,key,n,deg,{lead:7}),p=f.players[id],size=p.u.readUInt16LE(120)
 const origin=f.ball.slice(0,3),sign=f.sign[p.team]
 const V=capped(p,x.a,x.v,origin,x.shot,{size})
 const d=dispersion(p,{V,theta:x.theta,origin,sign,type2:x.shot,nearest:spaceNow(f,p),size})
 const base=key==='C'?loft(x.theta,d.reduced):x.launch.slice(3,6)
 const theta=Math.round(8192*Math.atan2(base[2],Math.hypot(...base.slice(0,2)))/Math.PI)
 function sample(i){
  const h=T(d.reduced*sin(theta+i+4096)/16384),z=T(d.reduced*sin(theta+i)/16384)
  const v=[T(T(sin(x.theta)/16)*h/1024),-T(T(sin(x.theta+4096)/16)*h/1024),z]
  const b=[...origin,...v,...x.launch.slice(6,9),T(Math.hypot(...v))]
  return {z,gate:key==='A'?free(b,f.ground):null}
 }
 return {theta,range:d.rise,low:sample(0),mid:sample(T(d.rise/2)),high:sample(d.rise)}
}
