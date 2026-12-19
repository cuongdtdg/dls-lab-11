import {order} from './read.mjs'
import {ramp,smoothTurn} from '../DLS27-reactions-167/model.mjs'
import {speed,attr,to,wrap,alpha} from '../DLS27-forecast-167/engine.mjs'
import {D2,interp as I} from '../DLS27-static-167/model.mjs'
import {height} from '../DLS27-forecast-167/flight.mjs'
import math from './math.json' with {type:'json'}
import clips from '../DLS27-forecast-167/clips.json' with {type:'json'}
import {step} from '../../dls-lab/src/physics.mjs'
const T=Math.trunc
export function sin(a){
 a&=16383
 return (a>=8192?-1:1)*math.sin[4096-Math.abs(4096-(a&8191))]
}
export function inverse(p,v){
 const top=T(attr(p,p.raw[4],math.speed[0],math.speed[1])*(100-Math.max(0,T((33750-p.energy)*6/33750)))/100)
 if(v<=math.base)return 0
 if(v>=top)return 16384
 const k=T((v-math.base)*4096/(top-math.base)),j=k>>5,w=k%32
 return T(((32-w)*math.inv[j]+w*math.inv[j+1])/32)
}
export function cap(p,r,s){
 if(p.mode!==3)return r
 return Math.min(r,inverse(p,I(Math.abs(s),0,64,9078,3204)))
}
export function velocity(p,r,a,drift=p.drift,weight=p.blend,old=p.old){
 const c=clips.variants[p.anim],v=T(speed(p,r)*c[0]/35),scale=p.mode===2?1024:4096
 return [a,a-4096].map((ang,j)=>{
    const base=T(T(sin(ang)/(16384/scale))*v/scale)+drift[j]
    return T((base*(1536-weight)+old[j]*weight)/1536)
 })
}
export function route(p,h,queue=true){
 if(p.special||![2,3].includes(p.mode)||!clips.variants[p.anim])return null
 let {x,y,run,drift,smooth}=p,a=p.angle+clips.variants[p.anim][1]
 const result=[]
 for(let j=1;j<=h;j++){
   const cmd=queue?order(p,Math.max(0,p.D-j)):null
   const goal=cmd??p.goal,target=cmd?.[2]??p.target
   const bearing=to([x,y],goal)
   const turn=Math.max(-64,Math.min(64,wrap(bearing-a)))
   a=p.mode===2?bearing:(a+turn)&16383
   smooth=smoothTurn(smooth,turn)
   run=cap(p,ramp(p,run,target),smooth)
   drift=drift.map(v=>T(3*v/4))
   const v=velocity(p,run,a,drift,j===1?p.blend:0)
   x+=v[0];y+=v[1]
   result.push([x,y,run,target])
 }
 return result
}
export function cache(f){
 const b=f.head.subarray(14648),n=b.readInt32LE(4)
 if(n<1||n>390)return null
 return {n,start:b.readInt32LE(),ball:Array.from({length:n+1},(_,j)=>[b.readInt32LE(8+8*j),b.readInt32LE(12+8*j),b.readInt32LE(3136+4*j)])}
}
export function free(f,n=389){
 const ball=[f.ball];let start=1
 for(let j=0;j<=n;j++){
  if(j)ball.push(step(ball[j-1],f.ground))
  if(ball[j][9]>12549)start=j+1
 }
 return {n,start,ball}
}
const roots=Array.from({length:4096},(_,i)=>Math.round(Math.sqrt(i)*256))
export function spaceNow(f,p){
 let d=Infinity
 for(const q of f.players)if(q.team!==p.team&&q.active){
  const dx=(q.x>>10)-(p.x>>10),dy=(q.y>>10)-(p.y>>10)
  d=Math.min(d,dx*dx+dy*dy)
 }
 if(d>=0x3ff0000)throw RangeError('outside observed pitch')
 let v
 if(d<4096)v=roots[d]>>>8
 else{
  let shift=11
  while(d<0xffc000){d*=4;shift++}
  const j=d>>>14,r=(d>>>4)&1023
  if(j>=4095)throw RangeError('outside interpolation table')
  v=(roots[j]*(1024-r)+roots[j+1]*r+512)>>>shift
 }
 return Math.min(v*1024,Math.min(38*32768-Math.abs(p.x),57*32768-Math.abs(p.y))>>>0)
}
export function flightLimit(f,p){
 if(f.head[192]===167&&f.head.readInt32LE(216))return reachHeight(f,p)
 const u=p.u.readUInt16LE(120)*64
 if(!p.slot&&Math.abs(p.x)<22*32768&&Math.abs(p.y)>39*32768)return height(p,f,{size:u/64})
 return I(spaceNow(f,p),5*32768,10*32768,u,T(u/4))
}
// Evidence at the observation tick only. Roles may not yet be assigned at release.
export function response(f,src,first){
 const roles=f.players.filter(p=>p.active&&p.task===4&&p.id!==src).sort((a,b)=>a.eta-b.eta||a.id-b.id)
 return {predicted:first,role:roles[0]?.id,ids:roles.map(p=>p.id),selected:f.selected,
   pick:roles[0]?.id??first,ambiguous:roles.length!==1}
}
export function reachHeight(f,p,{gate=true,space=true,distance=spaceNow(f,p)}={}){
 const h=f.head,o=192+12*p.team
 if(h[o]!==167||!h.readInt32LE(216))throw Error('height state missing')
 const leader=f.players[h[o+2]],on=gate&&h[o+3]&&leader&&leader.task!==9&&p.id===h[o+1]
 const c=i=>h.readInt32LE(216+4*i),u=64*p.u.readUInt16LE(120)
 const high=i=>T(u*c(i)/4096),extra=attr(p,p.raw[11],c(8),c(9))
 const keeper=!!(h.readInt32LE(188)&(1<<p.id))
 if(!space)return height(p,f,{size:u/64,special:on,keeper})
 if(keeper&&Math.abs(p.x)<22*32768&&Math.abs(p.y)>39*32768)return high(4)+extra
 return I(distance,32768*c(0),32768*c(1),on?high(3)+extra:high(2),high(5))
}
export function arrival(f,p,path,{tables,pose=true,scaled=true,special=false,locked=true,fallback=false,limit}={}){
 if(!p.active||p.mode===9||p.special||p.raw[3]<40||p.raw[3]>99)return null
 if(locked&&p.u.readInt8(81)>0&&p.u[80]<=2)return {k:p.u.readInt8(81),lock:true,xy:[p.u.readInt32LE(84),p.u.readInt32LE(88)]}
 const z=limit??height(p,f,{size:scaled?p.u.readUInt16LE(120):1024,special})
 const wait=p.delay,u=speed(p,8192),den=T((u+f.ball[9])*3/2)
 const [x,y]=pose?p.end:[p.x+wait*p.vx,p.y+wait*p.vy]
 const [vx,vy]=pose?p.vel:[p.vx,p.vy]
 let k=Math.max(wait,path.start)
 while(k<path.n){
   const [bx,by,bz]=path.ball[k]
   if(bz>z){k++;continue}
   const t=k-wait,w=alpha(p.raw[3],t,tables),m=T((16384-w)*t/128)
   const margin=T(w*u/16384)*t-D2(bx-x-T(vx*m/128),by-y-T(vy*m/128))
   if(margin>=-16384)return {k,xy:[bx,by],margin}
   k+=T((den-16385-margin)/den)
 }
 if(fallback){
   const n=path.n,t=Math.max(0,n-wait),b=path.ball[n]
   const w=alpha(p.raw[3],t,tables),m=T((16384-w)*t/128)
   const gap=D2(b[0]-x-T(vx*m/128),b[1]-y-T(vy*m/128))
   const adj=T((T(w*u/16384)*t-gap+16384)/u)
   return {k:Math.min(390,n-adj),xy:[b[0]-adj*b[3],b[1]-adj*b[4]],fallback:true}
 }
 return null
}
