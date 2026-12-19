import {horizon,forecast} from './territory.mjs'

// Row = one executable command. A column has the same meaning for every row.
export function choose(rows){
 if(!rows.length)return rows
 const best=rows[0].payoff.map((_,i)=>Math.max(...rows.map(r=>r.payoff[i])))
 for(const [serial,r] of rows.entries()){
  r.serial=serial
  if(r.payoff.length!==best.length||!r.payoff.every(Number.isFinite))throw Error('Invalid scenario')
  r.regret=Math.max(...best.map((x,i)=>x-r.payoff[i]))
  r.floor=Math.min(...r.payoff)
  r.value=r.payoff[0]
 }
 return rows.sort((a,b)=>a.regret-b.regret||b.floor-a.floor||b.value-a.value||b.margin-a.margin||(a.time??0)-(b.time??0))
}
export function gain(v,base,t){
 return (v-base)*(v>base?horizon/(horizon+t):1)
}
export function project(a,t){
 if(t<=a.delay)return {...a,keep:[a.delay-t,...a.base.slice(1)]}
 const end=forecast(a,t),prev=forecast(a,t-1)
 const vel=t>45?[0,0]:[end[0]-prev[0],end[1]-prev[1]]
 return {...a,keep:[0,...end,...vel]}
}
