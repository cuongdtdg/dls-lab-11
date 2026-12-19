// Offline integer submodels. See README for omitted state and approximations.
import {step,Q} from '../../dls-lab/src/physics.mjs'
import constants from '../../dls-lab/data/constants.json' with {type:'json'}
import clips from './clips.json' with {type:'json'}
import {D2,interp as I,predictRun,gate,point} from '../DLS27-static-167/model.mjs'
const T=Math.trunc,rad=Math.PI/8192,clamp=(x,l,h)=>Math.max(l,Math.min(h,x))
export const wrap=a=>((a+8192)&16383)-8192
export const heading=(x,y)=>Math.round(Math.atan2(x,-y)/rad)&16383
export const to=(p,g)=>heading(g[0]-p[0],g[1]-p[1])
const sin=a=>Math.round(16384*Math.sin(rad*(a&16383)))
function vec(a,v){
 let s=14
 while(Math.abs(v)>65536){v=T(v/2);s--}
 return [sin(a)*v>>s,(-sin(a+4096)*v)>>s]
}
const ray=(a,v)=>[T(T(sin(a)/16)*v/1024),T(-T(sin(a+4096)/16)*v/1024)]
const add=([x,y],[a,b])=>[x+a,y+b]
export function attr(p,raw,a,b){
 const x=clamp(40+T((raw-40)*Math.min(p.energy,33750)/33750),40,99)
 return a+T((x-40)*(b-a+1)/60)
}
export function speed(p,r){
 if(p.special||r<0)return null
 const l=constants.speed,i=T(r/128),w=r%128
 const c=T((l[2+Math.min(i,128)]*(128-w)+l[2+Math.min(i+1,128)]*w)/32)
 const base=constants.base[0],top=attr(p,p.raw[4],l[0],l[1])
 return T((base+T(c*(top-base)/16384))*(100-Math.max(0,T((33750-p.energy)*6/33750)))/100)
}
export function vStar(p){
 const c=clips.variants[p.anim],v=speed(p,p.run)
 return c&&v!==null&&[2,3].includes(p.mode)?vec(p.angle+c[1],T(v*c[0]/35)):null
}
export function project(p,h){
 const v=vStar(p)
 return v?predictRun([p.x,p.y],[0,0],[p.vx,p.vy],v,h):[p.x+h*p.vx,p.y+h*p.vy]
}
// Reduced calibration walk. Supply the native alpha arrays to race() when available.
export function walk(raw){
 const p={energy:37500,raw:[0,0,0,raw,40]},s=speed(p,8192),incr=attr(p,raw,78,100)
 let d=0
 return Array.from({length:391},(_,t)=>{
   if(!t)return 0
   d+=speed(p,Math.min(t*incr,8192))
   return T(16384*d/(s*t))
 })
}
const approx=[walk(40),walk(99)]
export function alpha(a,t,tables=approx){
 return Math.floor(((tables[0][t]*(99-a)+tables[1][t]*(a-40))>>>0)/59)
}
// Trajectory depends only on quantized launch speed and ground constants.
// No actor, angle, frame or control state is shared between decisions.
const rows=new Map()
export function passRow(v,ground){
 const id=ground.join(',')+'/'+Math.trunc((clamp(v,0,24030)+133)/267)
 if(rows.has(id))return rows.get(id)
 if(rows.size>=256)rows.clear()
 const row=computeRow(v,ground)
 Object.freeze(row.y);Object.freeze(row)
 rows.set(id,row)
 return row
}
function computeRow(v,ground){
 const speed=267*T((clamp(v,0,24030)+133)/267)
 let b=[0,0,4119,0,speed,T(speed*215/2048),T(speed/8),0,0,0]
 b[9]=T(Math.hypot(speed,b[5]))
 let mark=0
 const y=Array.from({length:390},(_,k)=>{
   b=step(b,ground)
   if(!mark&&b[4]<=12014)mark=k
   return b[1]
 })
 return {mark,y}
}
function S([x,y],[a,b]){return 1+T((x-a)/1024)**2+T((y-b)/1024)**2}
export function race(f,src,O,a,v,row,side,{tables,lead=16,ref=true,lag=true,penalty=true}={}){
 const dir=-Math.sign(f.players[side*11].y),g=f.players[(1-side)*11]
 const from=ref?add(O,vec(a,-24*v)):O
 const at=k=>add(O,ray(a,row.y[k]))
 let lo=0,hi=389,k=195
 while(hi-lo>1){
   const [x,y]=at(k)
   if(Math.abs(x)<38*Q&&Math.abs(y)<57*Q)lo=k
   else hi=k
   k=(lo+hi)>>1
 }
 let cost=hi,best=null
 const candidates=[]
 for(const p of f.players){
   if(!p.active||p.id===src||p.team!==side)continue
   const u=speed(p,8192)
   if(!u||Math.abs(wrap(a-to(from,project(p,15))))>4096)continue
   const raw=p.raw[3],den=u+v,l=lag?p.delay-lead:0,delay=Math.max(l,0)
   if(raw<40||raw>99)continue
   // In the pose branch xy48/50 are unavailable. Keep current velocity as a proxy.
   const rx=p.x+Math.max(lag?lead:0,p.delay*(lag?1:0))*p.vx
   const ry=p.y+Math.max(lag?lead:0,p.delay*(lag?1:0))*p.vy
   let j=Math.max(14,row.mark,delay,T(D2(p.x-O[0],p.y-O[1])/den))
   while(j<=Math.min(389,cost)){
     const target=at(j),t=clamp(j-delay,0,390),w=alpha(raw,t,tables),m=T((16384-w)*t/128)
     const gap=D2(target[0]-rx-T(m*p.vx/128),target[1]-ry-T(m*p.vy/128))
     const margin=T(w*u/16384)*t-gap
     if(margin < -24576){j+=T((den-24577-margin)/den);continue}
     const rawCost=j+(p.slot===0?30:0)
     if(rawCost>=cost)break
     const L=S([p.x,p.y],[0,dir*57*Q])
     const z=1024*(T(Math.sqrt(L))-T(Math.sqrt(S(target,[g.x,g.y]))))
     const score=rawCost+(penalty?I(z,-491520,163840,40,0):0)
     const c={id:p.id,k:j,score,L,target,delay:p.delay}
     candidates.push(c)
     if(score<cost||score===cost&&L>(best?.L??0)){best=c;cost=score}
     break
   }
 }
 return {best,candidates}
}
export function pass(f,src,O,a,v,mode=1,options={}){
 const side=f.players[src].team,h=mode===1?182:341,row=passRow(v,f.ground)
 const trials=[]
 let best=null
 for(const offset of mode?[0,h,-h,h+384,-h-384]:[0]){
   const angle=(a+offset)&16383
   const own=race(f,src,O,angle,v,row,side,options),opp=race(f,src,O,angle,v,row,1-side,options)
   const x=own.best,y=opp.best
   const score=!x&&!y?-512:(y?.score??1024)-(x?.score??1024)
   const trial={angle,offset,score,own:x,opp:y}
   trials.push(trial)
   if(!best||score>best.score){best=trial;if(score>30)break}
 }
 return {id:best.own?.id??null,angle:best.own?best.angle:a,offset:best.own?best.offset:0,trials}
}
export function inCone(O,a,sign,width=12){
 const b=x=>wrap(a-to(O,[x*Q,57*Q*sign]))
 return b(-width)*b(width)<0
}
export function liftB(n){return I(n,0,30,5340,16020)}
// Ordinary flag path of 8509fc. Inputs in engine angle units.
export function correct(p,O,angle,G,sign){
 const r=to(O,[sign*3.5*Q,sign*57*Q]),l=to(O,[-sign*3.5*Q,sign*57*Q]),g=to(O,G)
 let target
 if(wrap(g-r)>=0&&wrap(g-l)<=0){
   target=wrap(g-r)>-wrap(g-l)?r:l
   if(Math.abs(wrap(target-angle))>=455)target=wrap(angle-g)<0?r:l
 }else{
   target=(r+T(wrap(l-r)/2))&16383
   if(!(wrap(angle-r)>0&&wrap(angle-l)<0)){
     const edge=wrap(angle-r)<0?r:l
     target=(edge+Math.floor(wrap(target-edge)/2))&16383
   }
 }
 const delta=attr(p,p.raw[7],0,clamp(wrap(target-angle),-455,455))
 return {r,l,g,target,delta,angle:(angle+delta)&16383}
}
export function shotParams(p,n,special){
 const a=I(p.z,170,190,970,1030)
 const raw=2+T(((50*p.raw[7]+30*p.raw[6]+20*p.raw[1])*a+50000)/100000)
 const low=special?attr(p,raw,14418,17355):13884
 const high=special?attr(p,raw,18690,21894):21093
 const v=I(n,0,30,low,high)
 return {raw,low,high,v,loft:I(v,low,high,special?346:364,special?864:1024)}
}
export function shotBall(O,p,a,par,{size=1024,jitter=0,height=-284,noise=-64,spin=0}={}){
 const {v,loft}=par
 const vz=T(v*sin(loft+jitter+T(height*O[2]/(64*size)))/16384)+noise
 const [x,y]=ray(a,T(Math.sqrt(Math.max(0,v*v-vz*vz))))
 const m=T(spin*v/20826),sx=-T(y/4),sy=T(x/4),len=T(Math.hypot(sx,sy))||1
 return [...O.slice(0,3),x,y,vz,T(sx*m/len),T(sy*m/len),0,T(Math.hypot(x,y,vz))]
}
export function free(ball,ground){
 let b=ball,c=null
 for(let h=1;h<=180;h++){
   const n=step(b,ground)
   if(Math.abs(n[1])>=57*Q&&!c)c=point(b,n)
   if(Math.abs(n[1])>=0x1c97ca)return {h,c,gate:gate(c)}
   b=n
 }
 return {gate:false,c}
}
