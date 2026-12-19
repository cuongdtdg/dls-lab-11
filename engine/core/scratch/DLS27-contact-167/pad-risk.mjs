// Read-only scoring functions. Do not pass future frames to either warning.
export function preButton(frame,id,untilRelease){
 const p=frame.players[id]
 if(!p?.active||!p.has||frame.phase!==1||!frame.ok||untilRelease<1)return null
 const opp=frame.players.filter(x=>x.team!==p.team&&x.active&&Number.isFinite(x.eta)&&x.eta>=0)
 if(!opp.length)return null
 const q=opp.reduce((a,b)=>b.eta<a.eta?b:a)
 return {id:q.id,eta:q.eta,margin:q.eta-untilRelease,warn:q.eta<=untilRelease}
}
export function openingRisk(frame,id,k){
 if(!(k>0&&k<=55)||!frame.ok||frame.phase!==1)return null
 const p=frame.players[id]
 if(!p?.active)return null
 let best
 for(const r of frame.players){
  if(!r.active||r.team===p.team)continue
  const x=r.x-p.x,y=r.y-p.y,vx=r.vx-p.vx,vy=r.vy-p.vy
  const dt=Math.min(k,Math.max(0,-(x*vx+y*vy)/(vx*vx+vy*vy||1)))
  const depth=Math.hypot(x+vx*dt,y+vy*dt)/32768
  if(!best||depth<best.depth)best={id:r.id,depth,due:r.c(0x961),task:r.task,eta:r.eta,dt}
 }
 return best?{...best,warn:best.depth<=2.5&&best.due>0&&best.due<=k}:null
}
