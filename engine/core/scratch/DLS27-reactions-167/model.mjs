import {speed,attr,wrap,to,project} from '../DLS27-forecast-167/engine.mjs'
import clips from '../DLS27-forecast-167/clips.json' with {type:'json'}
import {D2,interp as I} from '../DLS27-static-167/model.mjs'
const T=Math.trunc,Q=32768,clamp=(x,l,h)=>Math.max(l,Math.min(x,h))
// 83c934 (field) or 83c578 (alternate initialization).
// E at initialization, not necessarily current energy.
export function queueDelay(p,energy=p.energy,alternate=false){
 const raw=p.raw[alternate?8:10]
 if(!Number.isInteger(raw)||!Number.isFinite(energy))throw Error('missing queue inputs')
 const w=clamp(T((raw-40)*Math.min(energy,33750)/33750),0,59)
 return alternate?10+T(-5*w/60):15+T(-6*w/60)
}
export function decodeOrder(origin,p,tolerance=1){
 const a=Math.abs(request(origin,p.goal,0)-p.target)
 const b=Math.abs(request(origin,p.goal,3)-p.target)
 return {error:Math.min(a,b),family:a<=tolerance&&b<=tolerance?'both':
   a<=tolerance?'01':b<=tolerance?'23':null}
}
// seq ends on the current observation. No access to orders still in the queue.
export function pending(seq,id,h){
 const p=seq.at(-1).players[id],d=queueDelay(p)+1
 if(h<1||h>d||seq.length<=d||p.target<=0||p.target>=16384||[5930,6075].includes(p.target))return null
 const family=decodeOrder(seq.at(-1-d).players[id],p).family
 if(family!=='01'&&family!=='23')return null
 const origin=seq.at(-1-d+h).players[id],task=family==='01'?0:3
 const v=seq.at(-2).players[id].goal
 const next=p.goal.map((x,i)=>x+h*(x-v[i]))
 const linear=request(origin,next,task)
 const far=Math.hypot(p.x-seq.at(-1).ball[0],p.y-seq.at(-1).ball[1])>=10*Q
 return {family,held:p.target,fixed:request(origin,p.goal,task),linear,guarded:family==='01'&&far?linear:p.target}
}
// 8470d4. A cold ring is unknown until all required orders have arrived.
export class Orders {
 constructor(delay){
   if(!Number.isInteger(delay)||delay<0||delay>=60)throw RangeError('delay')
   this.delay=delay;this.slots=Array(60);this.tick=null
 }
 step(t,order,override=-1,enabled=true){
   if(!Number.isInteger(t)||t<0||!Number.isInteger(override)||override< -1||override>=60)throw RangeError('tick/override')
   if(this.tick!==t-1)this.slots.fill(undefined)
   this.tick=t
   const d=enabled?override:0
   const get=k=>this.slots[(t+60-k)%60]
   this.slots[t%60]=structuredClone(order)
   if(d>=0&&d<=this.delay){
     const src=get(d)
     for(let i=d;i<=this.delay;i++)this.slots[(t+60-i)%60]=src
   }
   return structuredClone(get(d<0?this.delay:d))
 }
}
export function request(p,point,task){
 if(![0,1,2,3].includes(task))throw RangeError('task')
 const d=D2(T((point[0]-p.x)/4),point[1]-p.y)
 return task<2?I(d,-Q,17*Q,0,16384):I(d,-5*Q,10*Q,0,16384)
}
// 7c4d9c and 7c5460. a65ec0 extrapolates past 15.
export function lineGoal(p,point,{sign,line,future,offset,projectedY}){
 if(![1,-1].includes(sign)||![line,future,offset,projectedY].every(Number.isInteger))throw Error('missing line state')
 const v=speed(p,8192)
 if(!v)throw Error('unsupported speed')
 const t=clamp(offset+Math.max(0,T(sign*(line-p.y)/v)),0,60)
 const delta=future-line+1
 const limit=line+T((delta*t+T(delta/2))/16)-sign*12288
 const y=sign*(point[1]-limit)>0?I(sign*(projectedY-limit),-2*Q,0,point[1],limit):point[1]
 return {t,limit,goal:[point[0],y]}
}
export function taskOrder(p,task,point,context={}){
 if(p.has)return null
 if(task===4){
   const {slot,n,ballAtN}=context
   if(!Number.isInteger(n)||!Number.isInteger(slot))throw Error('missing Bpass')
   if(n<1||slot!==p.slot)return {goal:point,target:5930}
   const extra=T(D2(point[0]-ballAtN[0],point[1]-ballAtN[1])/8010)
   return {goal:point,solverTicks:T((n+extra)*3/4)}
 }
 const target=request(p,point,task)
 if(task===3)return {goal:point,target}
 const {goal,t,limit}=lineGoal(p,point,context)
 const dy=context.sign*(goal[1]-p.y)
 if(task===2){
   if(!Number.isInteger(context.tick)||!Number.isInteger(context.ballY))throw Error('missing tick/ball')
   const setBit=target>=5931&&dy>0&&context.sign*(p.y-context.ballY)>-5*Q&&!!(T((context.tick+7907*p.slot)/90)&1)
   return {goal,t,limit,target,setBit}
 }
 const {arg,flag,atOffset}=context
 if(!Number.isInteger(arg)||!Number.isInteger(flag))throw Error('missing caller state')
 const clear=task===1&&D2(point[0]-p.x,point[1]-p.y)<5*Q
 if(!p.mode&&D2(goal[0]-atOffset[0],goal[1]-atOffset[1])<=Q)return {hold:true,clear}
 const cap=target>=5931&&(target<7709||flag===0||(dy< -Q&&arg>3071))
 return {goal,t,limit,target:cap?5930:target,clear}
}
export function ramp(p,run=p.run,target=p.target){
 return run<target?Math.min(target,run+attr(p,p.raw[3],78,100)):Math.max(target,run-182)
}
export function smoothTurn(s,d){return T((7*s+d)/8)}
export function forecast(p,h){
 if(!Number.isInteger(h)||h<1||h>60)throw RangeError('horizon')
 const prior=project(p,h),steer=rollout(p,h)?.at(-1)
 if(!steer)return {prior,mid:prior,spread:null}
 return {prior,steer,mid:prior.map((v,i)=>(v+steer[i])/2),
    spread:Math.hypot(steer[0]-prior[0],steer[1]-prior[1])/Q}
}
export function blend(v,residual,weight=0,old){
 return v.map((x,i)=>{
   const a=x+T(3*residual[i]/4)
   return weight?T(((1536-weight)*a+weight*old[i])/1536):a
 })
}
function axis(a,v,scale){
 const s=T(Math.round(16384*Math.sin(a*Math.PI/8192))/(16384/scale))
 return T(s*v/scale)
}
export function base(p,r,a){
 const c=clips.variants[p.anim],v=T(speed(p,r)*c[0]/35),s=p.mode===2?1024:4096
 return [axis(a,v,s),axis(a-4096,v,s)]
}
// Fixed clip and goal hypothesis. Approximate inverse by monotone search.
export function rollout(p,h,{steer=true,residual=true,cap=true}={}){
 if(![2,3].includes(p.mode)||p.special||!clips.variants[p.anim]||p.run<0||p.target<0)return null
 let x=p.x,y=p.y,a=(p.angle+clips.variants[p.anim][1])&16383,s=p.smooth,r=p.run
 const b=base(p,r,p.mode===2?to([x,y],p.goal):a)
 let drift=residual?[p.vx-b[0],p.vy-b[1]]:[0,0]
 const path=[]
 for(let k=1;k<=h;k++){
   r=ramp(p,r)
   const bearing=to([x,y],p.goal)
   const turn=steer?clamp(wrap(bearing-a),-64,64):0
   a=p.mode===2?bearing:(a+turn)&16383
   s=smoothTurn(s,turn)
   if(cap&&p.mode===3){
     const max=I(Math.abs(s),0,64,9078,3204)
     if(speed(p,r)>max){
       let l=0,u=r
       while(u-l>1){const m=(l+u)>>1;if(speed(p,m)>max)u=m;else l=m}
       r=l
     }
   }
   const v=blend(base(p,r,a),drift)
   drift=drift.map(z=>T(3*z/4))
   x+=v[0];y+=v[1]
   path.push([x,y])
 }
 return path
}
