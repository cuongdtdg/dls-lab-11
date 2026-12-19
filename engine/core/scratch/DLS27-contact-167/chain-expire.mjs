import cfg from './chain-constants.json' with {type:'json'}
import {D2} from '../DLS27-static-167/model.mjs'
import {step} from '../../dls-lab/src/physics.mjs'
const T=Math.trunc,keys=[...'ABC']
export function earlyDrop(f,p,eta=p.eta){
 const [k,l,,,w,h]=cfg.values
 let ball=f.ball,dist=Infinity,z
 for(let j=1;j<=Math.max(k,l);j++){
  ball=step(ball,f.ground)
  if(j===k)z=ball[2]
  if(j===k||j===l)dist=Math.min(dist,D2(ball[0]-p.x-p.vx*j,ball[1]-p.y-p.vy*j))
 }
 const size=p.u.readUInt16LE(120),limit=T(cfg.base*k/2)+T(size*w/128)
 return {dist,z,eta,limit,attempt:dist<=limit&&z<4096+T(h*size/128),clear:dist>0x28000&&eta>=181}
}
