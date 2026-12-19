import {passRow,heading} from '../DLS27-forecast-167/engine.mjs'
import {sin} from '../DLS27-field-167/predict.mjs'
import {rotate,degError} from './model.mjs'
import live from './live.json' with {type:'json'}
const T=Math.trunc
export function travel(speed,d,ground){
 if(speed<=0)return null
 let k=T(d/speed),t=T(3*k/2)
 if(k<2)return t
 const s=Math.min(speed,24029),i=T(s/267),r=T(1024*(s%267)/267)
 const [a,b]=[i,i+1].map(j=>passRow(j*267,ground).y)
 while(k>1){
  const j=Math.max(0,Math.min(t,388))
  const x=T(((1024-r)*a[j]+r*b[j])/1024)
  k>>=1;t+=x>=d?-k:k
 }
 return t
}
export function loft(theta,v){
 const [a,b,c,d]=live.values.slice(4,8)
 const tilt=c+T(((v-a)*(d-c+1)+T((d-c+1)/2))/(b-a+1))
 const z=T(v*sin(tilt)/16384),h=T(v*sin(tilt+4096)/16384)
 return [T(T(sin(theta)/16)*h/1024),-T(T(sin(theta+4096)/16)*h/1024),z]
}
export function correction(e){
 const {v,mid,t:h}=e.lock
 const x=e.ball.slice(3,6)
 const draw=rotate(v,e.ball[8],h),center=rotate(v,mid,h)
 const range=Array.from({length:256},(_,i)=>rotate(v,mid+i-128,h))
 const match=w=>x.every((y,j)=>w[j]===y)
 return {h,exact:match(draw),possible:range.some(match),err:degError(heading(...x),heading(...center)),delta:x.map((a,i)=>a-draw[i])}
}
