import {D2,interp as I} from '../DLS27-static-167/model.mjs'
import {to} from '../DLS27-forecast-167/engine.mjs'
const T=Math.trunc,Q=32768
// Input is the engine's projected position, not necessarily the measured XY.
export function weight(y,sign,oppositeLine){
 const a=sign*(y-oppositeLine),b=sign*y+57*Q
 if(a>=18*Q||b<=26*Q)return 0
 return T(I(a,6*Q,18*Q,4096,0)*I(b,26*Q,73*Q,0,4096)/4096)
}
// Only for a valid positive helper slot. Unknown draw is deliberately unresolved.
export function assist({slot,sign,point,self,helper,timer,draw}){
 if(!Number.isInteger(slot)||slot<1||slot>10)return false
 if(sign*(self[1]-point[1])>0)return false
 // hbhrwb5j = 0, so the nonnegative distance always clears this gate.
 if(D2(point[0]-helper[0],point[1]-helper[1])<0)return false
 if(timer>0)return true
 const gap=D2(point[0]-Math.max(-4*Q,Math.min(4*Q,point[0])),point[1]+sign*57*Q)
 if(gap>50*Q)return false
 return draw==null?null:draw<32
}
function vector([x,y],[gx,gy],size){
 const dx=gx-x,dy=gy-y,n=T(Math.sqrt(dx*dx+dy*dy))
 return n?[T(size*dx/n),T(size*dy/n)]:[0,size]
}
// Slot 12 uses the engine angle table. Unit vector approximation here.
// Slot 13 uses integer normalization a63f68.
export function pressure(slot,{anchor,goal,h,self,opponent,opponentFuture,sign,oppositeLine,base,flag}){
 if(![12,13].includes(slot))throw RangeError('slot')
 const keep=slot===12
 const size=keep?I(weight(self[1],sign,oppositeLine),0,4096,base,12*Q):4005*h
 if(!Number.isFinite(size))throw Error('missing pressure inputs')
 const v=vector(anchor,goal,size)
 const point=anchor.map((x,i)=>x+v[i]+(keep?opponentFuture[i]-opponent[i]:0))
 const still=keep&&D2(point[0]-self[0],point[1]-self[1])<=Q
 return {point,angle:still?-1:to(self,point),code:keep?(flag==null?null:flag?9:1):5}
}
