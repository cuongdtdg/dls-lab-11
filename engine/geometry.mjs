import {D2} from './core/scratch/DLS27-static-167/model.mjs'
import {step} from './core/dls-lab/src/physics.mjs'
const T=Math.trunc,X=0x20636,Y=57*32768,Z=0x15b8b,R=0x1599
// 7d6704 and a6433c. Candidate closest point, before refinement and bounce.
export function segment(a,b,c,d){
 const u=b[0]-a[0],v=b[1]-a[1],den=u*u+v*v
 if(1+T((c-b[0])/1024)**2+T((d-b[1])/1024)**2>32768)return null
 const t=den?Math.min(4096,Math.max(0,T(((c-a[0])*u+(d-a[1])*v)*4096/den))):0
 const dist=D2(a[0]+T(t*u/4096)-c,a[1]+T(t*v/4096)-d)
 return dist<=R?{t,dist}:null
}
export function frameRisk(a,b){
 const y=b[1]<0?-Y:Y
 if(Math.min(Math.abs(a[1]-y),Math.abs(b[1]-y))>R&&Math.sign(a[1]-y)===Math.sign(b[1]-y))return []
 const hits=[]
 function test(part,i,j,k,c,d,lo,hi){
  const s=segment([a[i],a[j]],[b[i],b[j]],c,d)
  if(!s)return
  const third=a[k]+T((b[k]-a[k])*s.t/4096)
  if(third>=lo&&third<=hi)hits.push({part,...s})
 }
 test('left',0,1,2,-X,y,0,Z)
 test('right',0,1,2,X,y,0,Z)
 test('bar',1,2,0,y,Z,-X,X)
 return hits
}
export function firstRisk(ball,ground,h=180){
 if(!Number.isInteger(h)||h<0||h>389||!ground)throw RangeError('horizon/ground')
 for(let j=1;j<=h;j++){
  const b=step(ball,ground),hits=frameRisk(ball,b)
  if(hits.length)return {j,hits}
  ball=b
 }
 return null
}
