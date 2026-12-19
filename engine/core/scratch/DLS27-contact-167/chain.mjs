// Offline, single-actor decision support. Neither sends controls nor selects tactics.
import {compare,atOpening,handoff,state} from './chain-model.mjs'
import {earlyDrop} from './chain-expire.mjs'
import {branches} from './chain-path.mjs'
import {readQueues,transition} from './chain-input.mjs'
import {openingRisk} from './pad-risk.mjs'
const keys=[...'ABC']
export function predict(frame,id,intent){
 if(!frame?.ok||frame.phase!==1||!frame.att||id!==frame.selected||!frame.players[id]?.active)return {stage:'unavailable'}
 const p=frame.players[id],s=state(frame,id)
 const armed=keys.filter(k=>s.queue[k].left>0),held=keys.filter(k=>s.queue[k].held)
 const kick=s.group==='KICK'&&s.rem>0
 const stage=kick?'locked':held.length?'charging':armed.length?'queued':p.has?'carry':p.task===4?'incoming':'unassigned'
 const info={t:frame.tick,id,stage,s,armed,held}
 if(kick||s.group==='CONTROL'&&s.rem>0)info.open=atOpening(frame,id)
 if(stage==='locked'||stage==='unassigned')return info
 if(!p.has&&p.task===4)info.approach=earlyDrop(frame,p)
 if(stage==='charging'||stage==='queued'){
  info.canOpenNext=handoff(frame,id)
  return info
 }
 if(!intent)return info
 if(!keys.includes(intent.key)||!Number.isInteger(intent.n)||intent.n<1||intent.n>30||!Number.isFinite(intent.deg))throw Error('intent')
 info.options=compare(frame,id,intent).options
 if(stage==='incoming'&&intent.key==='A'&&intent.n===7)info.edits=branches(frame,id,intent.deg)
 return info
}
// Update from the last complete snapshot and one accepted edge set. ETA is optional.
// An ETA measured in the new tick is a correction, never a pre-button forecast.
export function advance(frame,edges,angle,{eta,clock=true}={}){
 const p=frame.players[frame.selected],q=readQueues(frame)
 const z=transition(q,edges,angle,clock)
 const approach=!p.has&&keys.some(k=>z.queues[k].left)?earlyDrop(frame,p,eta??p.eta):null
 return {...z,approach,updated:eta!==undefined,dropCandidate:!!approach?.clear}
}
export function monitor(frame,id,deadline){
 const k=deadline-frame.tick
 if(!frame.ok||frame.phase!==1||k<=0)return null
 return {t:frame.tick,k,risk:openingRisk(frame,id,k),task:frame.players[id].task}
}
