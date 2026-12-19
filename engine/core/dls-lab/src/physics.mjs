import constants from '../data/constants.json' with { type: 'json' }
const T = Math.trunc
export const Q = 32768
// Discrete ball dynamics. Preserve signed floor shifts and truncation toward zero separately.
export function step(ball, ground = constants.ground) {
  let [X,Y,Z,x,y,z,A,B,F,s] = ball
  X+=x; Y+=y; Z+=z
  if (z<=0 && Z<=4119) {
    Z=4119
    const g=-z<=1335?1024:-z>=4005?2048:1024+T((1025*(-z-1335)+512)/2671)
    const k=T(2*g/5)
    const a=A+T((T(-y*1024/388)-A)*g/4096)
    const b=B+T((T(x*1024/388)-B)*g/4096)
    x+=T((T(B*388/1024)-x)*k/4096)
    y+=T((T(-A*388/1024)-y)*k/4096)
    let [bounce,f]=ground
    if (s && (8192-f)*s<163840) f=T((8192*Math.max(s,20)-163840)/s)
    ;[x,y,A,B,F]=[x,y,a,b,F].map(w=>T(w*f/8192))
    z=z*bounce > -811008 ? 0 : -98-T(z*bounce/8192)
  } else {
    const a=constants.air[Math.max(0,Math.min(90,T((s+133)/267)))]
    ;[x,y,z,A,B,F]=[x,y,z,A,B,F].map(w=>T(w*a/8192))
    const [i,j,k]=[A,B,F].map(w=>Math.floor(w/64))
    const [l,m,n]=[x,y,z].map(w=>Math.floor(Math.abs(w)*w/131072))
    x+=Math.floor((j*n-k*m)/1024)
    y+=Math.floor((k*l-i*n)/1024)
    z+=Math.floor((i*m-j*l)/1024)-98
  }
  return [X,Y,Z,x,y,z,A,B,F,Math.floor(Math.sqrt(x*x+y*y+z*z))]
}
export function project(p,prev,h) {
  let ax=0, ay=0
  if(prev && prev.mode===3 && p.mode===3 && p.anim===prev.anim){
    ax=p.vx-prev.vx; ay=p.vy-prev.vy
    if(ax*ax+ay*ay>180**2) ax=ay=0
  }
  const gain=h<=6?1:h<=12?.5:0
  return [p.x+p.vx*h+gain*h*(h+1)*ax/2,p.y+p.vy*h+gain*h*(h+1)*ay/2]
}
export function predict(frame,prev,horizon=24){
  let b=frame.ball, approach=null
  const path=[]
  for(let h=0;h<=horizon;h++){
    if(h){b=step(b,frame.ground);path.push(b.slice(0,3))}
    if(!approach && b[2]<=2*Q){
      let limit=(1.5*Q)**2
      for(const p of frame.players){
        if(!p.active)continue
        // Fixed-velocity baseline used by the measured 24-tick approach test.
        const d=(p.x+h*p.vx-b[0])**2+(p.y+h*p.vy-b[1])**2
        if(d<=limit){limit=d;approach={id:p.id,h}}
      }
    }
  }
  return {path,approach,ghost:frame.players.map(p=>project(p,prev?.players[p.id],6))}
}
