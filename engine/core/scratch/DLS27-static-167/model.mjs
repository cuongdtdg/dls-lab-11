// Pure integer subexpressions for offline analysis. Valid field-sized inputs.
const T=Math.trunc,Q=32768,Y=57*Q
export function D2(x,y){
  x=Math.abs(x); y=Math.abs(y)
  if(!x||!y)return x+y
  let up=0,down=0
  while(Math.max(x,y)<15*16384){x*=4;y*=4;up+=2}
  while(Math.max(x,y)>=63*16384){x>>>=1;y>>>=1;down++}
  const i=x>>>14,j=y>>>14,u=(x>>>4)&1023,v=(y>>>4)&1023
  const tab=(a,b)=>Math.round(16384*Math.sqrt(a*a+b*b))
  const row=k=>(tab(i,k)*(1024-u)+tab(i+1,k)*u)>>>10
  return ((((row(j)*(1024-v)+row(j+1)*v)>>>10)<<down)>>up)
}
const sub=(a,b)=>a.map((x,i)=>x-b[i])
function normal([x,y]){
  const len=T(Math.sqrt(x*x+y*y))
  return len?[T(Q*x/len),T(Q*y/len)]:[0,Q]
}
export function retryGate(u14,u15,p14,p15,size){
  const a=normal(sub(u14,p14)),r=sub(sub(u15,a),p15)
  const d14=D2(...sub(sub(u14,a),p14)),d15=D2(...sub(r,normal(r)))
  return {d14,d15,eligible:d15>=d14&&d14<32*size}
}
export function predictRun(pos,offset,v,vStar,m){
  const w=T(4096*m/(m+15))
  return pos.map((x,i)=>x+offset[i]+m*T((w*vStar[i]+(4096-w)*v[i])/4096))
}
export function interp(x,lo,hi,a,b){
  if(!(hi>lo))throw RangeError('increasing endpoints required')
  const d=b-a+1
  return x<=lo?a:x>=hi?b:a+T(((x-lo)*d+T(d/2))/(hi-lo+1))
}
export function point(a,b){
  const dy=Math.abs(b[1]-a[1])
  const f=dy?4096-T((Math.abs(b[1])-Y)*4096/dy):4096
  return a.slice(0,3).map((v,i)=>v+T((b[i]-v)*f/4096))
}
export function gate(c){
  return !!c&&Math.abs(c[0])<131072&&c[2]<=0x15554&&Math.abs(Math.abs(c[1])-Y)<=7879
}
