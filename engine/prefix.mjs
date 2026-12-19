import {program} from './core/scratch/DLS27-contact-167/chain-path.mjs'
import {sequence,readQueues} from './core/scratch/DLS27-contact-167/chain-input.mjs'
import {options} from './options.mjs'
import {groups} from './core/scratch/DLS27-contact-167/load.mjs'
export {program}
// The caller supplies a plan of accepted edges, never a slice of future replay.
// Horizon is only the period covered by the supplied inputs.
export function prefix(f,inputs){
 if(!f?.ok||f.phase!==1||!f.att||f.tier!=='contact'||!f.ground||f.mask!==f.touch)return null
 if(!Array.isArray(inputs)||!inputs.length||inputs.length>105)throw RangeError('edge sequence')
 const p=f.players[f.selected]
 if(groups[p.anim]==='KICK'&&p.c(0x961)>0)return {branch:'already-open',due:f.tick+p.c(0x961)}
 if(p.has||p.task!==4||p.eta<=0||p.eta>=390)return null
 const limit=p.eta-15
 if(limit<1)return {branch:'unresolved',limit}
 const states=sequence(readQueues(f),inputs.slice(0,limit))
 const end=states.at(-1).queues
 const armed=[...'ABC'].filter(k=>end[k].left)
 const base={limit,covered:states.length,queues:end,uncovered:limit-states.length}
 if(armed.length>1||Object.values(end).some(q=>q.held))return {...base,branch:'unresolved'}
 if(!armed.length)return {...base,branch:'control-or-loose'}
 const key=armed[0],q=end[key]
 if(q.left<=base.uncovered||q.aim<0||!q.power)return {...base,branch:'unresolved'}
 const proposed={key,n:q.power,deg:q.aim*360/16384-180}
 const option=options(f,proposed,{single:true})[0]
 // Charge and risk from a fresh press would have a different time origin.
 const {aim,vel,origin,kind,clip,family,top,margin,gk,gate}=option
 return {...base,branch:'kick-candidate',proposed,eta:p.eta,action:{aim,vel,origin,kind,clip,family,top,margin,gk,gate}}
}
