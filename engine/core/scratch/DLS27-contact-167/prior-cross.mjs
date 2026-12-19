import {sin} from '../DLS27-field-167/predict.mjs'
import {wrap} from '../DLS27-forecast-167/engine.mjs'
import table from './prior-atan.json' with {type:'json'}
const T=Math.trunc,Q=32768
export function direction(dx,dy){
 let x=Math.abs(dx),y=Math.abs(dy)
 if(x+y===0)return 0
 while(Math.max(x,y)>=1048576){x>>=2;y>>=2}
 let a=x>y?4096-table[T(y*2048/x)]:table[T(x*2048/y)]
 if(dy>0)a=8192-a
 return (dx<0?-a:a)&16383
}
export function cross(f,id,a,[x,y]){
 const p=f.players[id],d=f.sign[p.team]
 if(f.phase!==1||p.y*d<=29*Q||Math.abs(p.x)<=6*Q||Math.abs(wrap(a-(d>0?8192:0)))>2048)return null
 const distance=T((y-d*58*Q)*1024/(2*sin(a+4096)))
 const at=x+T(distance*2*sin(a)/1024)
 if(distance<0||Math.abs(at)<=10*Q)return null
 const along=y-50*Q*d
 const aim=direction((x>=0?-10:10)*Q-x,-(along-T(along/3)))
 return {aim,at,conditional:Math.abs(at)>Math.abs(x)+4*Q}
}
