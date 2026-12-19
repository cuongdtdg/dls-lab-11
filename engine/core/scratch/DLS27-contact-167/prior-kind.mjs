import {step} from '../../dls-lab/src/physics.mjs'
import {D2} from '../DLS27-static-167/model.mjs'
const Q=32768,T=Math.trunc
// 851ae0. Normal play only, no remap to 7 in caller.
export function classify(f,src,b){
 const d=f.sign[f.players[src].team],[x,y,z,vx,vy,vz]=b,s=T(Math.hypot(vx,vy,vz))
 const end=side=>D2(Math.max(0,Math.abs(x)-4*Q),y-57*Q*side)
 const home=end(-d),away=end(d)
 let k=1,h,pt=b
 for(;k<=179;k++){
  pt=step(pt,f.ground)
  if(pt[1]*d>57*Q)break
  if(pt[2]<4120)h??=k
 }
 h??=k
 const w=Math.max(65536,3*s+T(away/9))+T((100-k)*Q/60)+T((home-(k-h)*3*Q)/60)
 const ax=Math.abs(pt[0]),cross= y*d>0x108000 && Math.abs(x)>0xac000 && s>=0x29b9&&s<=0x4901&&vz>=2671&&Math.abs(vx)>2*Math.abs(vy)&&vx*T(x/1024)<0
 const clear=home<0x118000&&s>=0x3427&&vz>T(s/4)&&(home<0x78000||vx*x+vy*(y+57*Q*d)>0)
 const high=s>=0x3427&&vy*d>0&&vz>=3073&&Math.abs(vy)>2*Math.abs(vx)||s>=0x1f4b&&vz>T(s/3)
 const code=k<=119&&ax<4*Q+T(w/2)?2:cross?6:k<=179&&ax<4*Q+w?2:clear?5:high?3:1
 return {code,k,h,home,away,s,w}
}
