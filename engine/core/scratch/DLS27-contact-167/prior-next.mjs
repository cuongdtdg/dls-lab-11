import {prior,kickPool,tag,attribute58,keeper} from './prior.mjs'
import {step} from '../../dls-lab/src/physics.mjs'
import {classify} from './prior-kind.mjs'
import {heading,free} from '../DLS27-forecast-167/engine.mjs'
import {route} from '../DLS27-field-167/predict.mjs'
const T=Math.trunc
export function next(f,id,key,n,deg){
 const v=prior(f,id,key,n,deg),p=f.players[id],side=attribute58(f,id)
 let u=f.ball
 for(let i=0;i<v.m.h;i++)u=step(u,f.ground)
 const nominal=v.ball.slice(3,6).map(x=>T(x*v.m.v/v.m.speed))
 const pool=incoming=>kickPool(p,v.m.theta,tag(p,nominal,incoming),side,p.angle,u[2])
 const advanced=pool(u.slice(3,6)),zero=pool([0,0,0])
 const h=v.m.h,extrap=route(p,h)?.at(-1),ball=v.ball.slice()
 const dx=(extrap?.[0]??p.x)-p.x,dy=(extrap?.[1]??p.y)-p.y
 const factor=Math.min(1,2*32768/(Math.hypot(dx,dy)||1))
 ball[0]+=T(dx*factor);ball[1]+=T(dy*factor)
 const alt=key==='A'?{gk:keeper(f,id,ball),gate:free(ball,f.ground).gate}:null
 return {v,advanced,zero,alt,kind:classify(f,id,v.ball).code}
}
