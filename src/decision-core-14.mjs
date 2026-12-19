// Unified, offline decision core. It consumes a decoded DLS frame and returns
// a plan description. It does not send controls, open devices, read replay, or
// start a game.
import {build, reach, control, dist, inside} from './space.mjs'
import {prepare, valueAt, threat, windowAt} from './territory.mjs'
import {attack} from './offense.mjs'
import {defend} from './defense.mjs'
import {arrivalNow} from '../engine/index.mjs'
import {Pilot} from './pilot.mjs'
import {beliefFromFrame, makeAction, planAndOr, controlMarginBounds, lexCompare} from '../research/decision-model-13.mjs'
import {Q} from '../engine/index.mjs'

const GRID={cols:27,rows:18,width:76,height:114}
const finite=(x,d=0)=>Number.isFinite(x)?x:d
const xy=p=>[p.x/Q,p.y/Q]
const clone=x=>x==null?x:JSON.parse(JSON.stringify(x))

function possessionMode(f,s){
 const owner=f.owners?.length===1?f.owners[0]:null
 const selected=f.players?.[f.selected]
 const own=owner!=null&&f.players?.[owner]?.team===selected?.team
 return {owner,own,contested:(f.owners?.length??0)>1,incoming:!owner&&selected?.task===4}
}

function chaseContext(f,s){
 const arrival=arrivalNow(f)
 const rank=arrival?.ranks?.find(x=>x.id===f.selected)
 const to=rank?.xy?[rank.xy[0]/Q,rank.xy[1]/Q]:s.me?.xy??[f.ball[0]/Q,f.ball[1]/Q]
 return {intercept:true,kind:'Đón bóng',deg:0,to,eta:rank?.k??s.me?.p?.eta??0,
   margin:rank?.margin??391,value:threat(s,to,rank?.k??0),reason:'Tiếp cận corridor',safe:true}
}

function candidateRows(f,s){
 const mode=possessionMode(f,s),chase=chaseContext(f,s),pilot=new Pilot()
 if(!mode.own&&mode.owner!=null){
  return defend(prepare(s),s.people.find(x=>x.id===mode.owner),null,pilot).actions
 }
 if(mode.own||mode.incoming){
  const result=attack(s,mode.incoming,chase,pilot)
  return result.actions
 }
 return [chase]
}

function family(row){
 if(!row)return 'wait'
 if(row.shot)return 'shot'
 if(row.kind==='Dẫn bóng')return 'carry'
 if(row.kind==='Khống chế')return 'control'
 if(row.kind==='Áp sát')return 'press'
 if(row.kind==='Bọc lót')return 'support'
 if(row.key==='C'||/bổng|Tạt|Chọc khe/.test(row.kind??''))return 'loftPass'
 if(row.key==='B')return 'groundPass'
 return 'other'
}

function tacticalState(belief,s,action,response){
 const f=s.f, mode=possessionMode(f,s)
 const selectedHypothesis=response.owner??f.selected
 const awaitObservation=selectedHypothesis!==f.selected&&response.possession==='ours'
 const next={
  belief,
  family:family(action),
  label:response.label,
  time:finite(response.duration,action.time??action.eta??30),
  owner:response.owner??mode.owner,
  possession:response.possession??(mode.own?'ours':'unknown'),
  ball:response.ball??f.ball,
  target:response.target??action.to??null,
  corridor:response.corridor??[],
  responseClass:response.responseClass??'supported',
  terminal:!!response.terminal||awaitObservation,
  selectedHypothesis,
  awaitObservation,
  controlField:null,
  history:[...(belief.history?.transitions??[]),{family:family(action),response:response.label}]
 }
 return next
}

function actionBounds(row,s,belief){
 const mode=possessionMode(s.f,s)
 const ready=mode.own||mode.incoming||family(row)==='press'||family(row)==='support'
 const selected=s.f.selected
 const target=row.to??row.fastAt??row.aimPoint??null
 const duration=Math.max(1,Math.ceil(row.time??row.eta??30))
 const action=makeAction({
  family:family(row)==='loftPass'?'loftPass':family(row)==='groundPass'?'groundPass':
    family(row)==='shot'?'shot':family(row)==='carry'?'carry':family(row)==='press'?'press':
    family(row)==='support'?'support':family(row)==='control'?'intercept':'carry',
  actor:selected,target,parameters:{key:row.key??null,n:row.n??null,deg:row.deg??null},
  commitment:{start:0,cancelDeadline:Math.max(0,duration-2),releaseDeadline:duration},
  interruptibility:row.key?'committed':'interruptible',
  evidenceRequired:['selected','queue','ownership'],
  preconditions:()=>ready,
  transition:(state, response)=>tacticalState(state,s,row,response)
 })
 return {action,row,duration,target}
}

function responseSet(s,row,belief){
 const fam=family(row), duration=Math.max(1,Math.ceil(row.time??row.eta??30))
 const corridor=(row.preview??[]).map((at,i)=>({at:[at[0],at[1]],time:(i+1)*4,height:at[2]}))
 const base={duration,ball:row.launch??s.f.ball,target:row.to??null,corridor}
 if(fam==='shot'){
  const branches=[]
  branches.push({...base,label:'goal-corridor',responseClass:row.gk?'supported':'forced',possession:'terminal',terminal:!row.gk})
  if(row.gk||row.uncertain)branches.push({...base,label:'keeper-intervention',responseClass:'supported',possession:'free',terminal:true})
  if(row.frameGap<=0||row.narrow)branches.push({...base,label:'blocked-or-wide',responseClass:'supported',possession:'free',terminal:true})
  return branches
 }
 if(fam==='groundPass'||fam==='loftPass'){
  const branches=[]
  if(row.receiver!=null&&row.margin>0&&row.fast>0)
    branches.push({...base,label:'receiver-contact',owner:row.receiver,possession:'ours',responseClass:'forced'})
  if(row.receiver!=null&&row.margin<=0)
    branches.push({...base,label:'duel-at-contact',owner:null,possession:'contested',responseClass:'supported',terminal:true})
  if(row.fast<=0||row.uncertain)
    branches.push({...base,label:'opponent-interception',owner:null,possession:'opponent',responseClass:'supported',terminal:true})
  branches.push({...base,label:'no-contact',owner:null,possession:'free',responseClass:'speculative',terminal:true})
  return branches
 }
 if(fam==='carry'||fam==='control'){
  const branches=[{...base,label:'continue-under-control',owner:s.f.selected,possession:'ours',responseClass:'forced'}]
  if(row.uncertain||row.margin<=0)
    branches.push({...base,label:'pressure-or-duel',owner:null,possession:'contested',responseClass:'supported',terminal:true})
  branches.push({...base,label:'lost-control',owner:null,possession:'opponent',responseClass:'speculative',terminal:true})
  return branches
 }
 if(fam==='press'||fam==='support'){
  return [
   {...base,label:'defensive-task-holds',possession:'free',responseClass:'forced'},
   {...base,label:'carrier-escapes',possession:'opponent',responseClass:'supported',terminal:true},
   {...base,label:'support-delayed',possession:'free',responseClass:'speculative'}
  ]
 }
 return [{...base,label:'unmodeled-response',possession:'unknown',responseClass:'speculative'}]
}

function controlField(s,belief,corridor=[],uncertaintyTicks=0){
 const values=[]
 const own=s.people.filter(a=>a.own&&a.valid),foes=s.people.filter(a=>!a.own&&a.valid)
 const horizon= corridor.length ? Math.max(...corridor.map(x=>x.time??0)) : 0
 for(let j=0;j<GRID.rows;j++)for(let i=0;i<GRID.cols;i++){
  const at=[(j+.5)*GRID.width/GRID.rows-38,((i+.5)*GRID.height/GRID.cols-57)*s.sign]
  const targetTime=corridor.length?Math.min(horizon,Math.max(0,Math.round(corridor.reduce((best,x)=>
    Math.abs((x.at?.[0]??at[0])-at[0])+Math.abs((x.at?.[1]??at[1])-at[1])<best.d?{d:Math.abs((x.at?.[0]??at[0])-at[0])+Math.abs((x.at?.[1]??at[1])-at[1]),time:x.time??0}:best,{d:Infinity,time:0}).time))):0
  const ownEta=own.map(a=>reach(a,...at)).filter(Number.isFinite)
  const foeEta=foes.map(a=>reach(a,...at)).filter(Number.isFinite)
  const ownMin=ownEta.length?Math.min(...ownEta):391,ownMax=ownEta.length?ownMin+uncertaintyTicks:391
  const foeMin=foeEta.length?Math.min(...foeEta):391,foeMax=foeEta.length?foeMin+uncertaintyTicks:391
  const margin=controlMarginBounds({earliest:ownMin,latest:ownMax+uncertaintyTicks},
    {earliest:foeMin,latest:foeMax+uncertaintyTicks})
  values.push({x:at[0],y:at[1],t:targetTime,...margin,threat:threat(s,at,targetTime),
    value:valueAt(s,at,targetTime),window:windowAt(s,at,targetTime,true)})
 }
 const guaranteed=values.filter(x=>x.classification==='guaranteed-own')
 const contested=values.filter(x=>x.classification==='contested')
 const threatGain=guaranteed.reduce((sum,x)=>sum+Math.max(0,x.threat),0)
 return {rows:GRID.rows,cols:GRID.cols,values,guaranteedCount:guaranteed.length,
  contestedCount:contested.length,threatGain,uncertaintyTicks}
}

function valueVector(state,s,field){
 const own=state.possession==='ours'?1:state.possession==='opponent'?-1:0
 const safe=state.possession==='opponent'?-1:state.possession==='contested'?0.25:1
 const progress=state.target?((state.target[1]-s.me.xy[1])*s.sign)/114:0
 const threatGain=finite(field?.threatGain)/Math.max(1,field?.values?.length??1)
 const creation=finite(field?.guaranteedCount)/Math.max(1,field?.values?.length??1)
 const exposure=state.responseClass==='speculative'?0.5:0
 return [safe,1-exposure,1,1,threatGain,progress,creation,own,1-(field?.contestedCount??0)/Math.max(1,field?.values?.length??1)]
}

function composeStateValue(immediate,future){
 const lower=[...(future.lower??[])],upper=[...(future.upper??[])]
 for(let i=0;i<4;i++){
  lower[i]=Math.min(immediate.lower?.[i]??0,lower[i]??0)
  upper[i]=Math.min(immediate.upper?.[i]??0,upper[i]??0)
 }
 return {lower,upper}
}

function normalizeRows(s,belief,limit=48){
 return candidateRows(s.f,s).slice(0,limit).map(row=>actionBounds(row,s,belief))
}

export function createDecisionContext(frame,config={}){
 if(!frame?.ok||frame.phase!==1||!frame.ground)return null
 const s=prepare(build(frame))
 const belief=beliefFromFrame(frame,config.previousBelief??null)
 const candidates=normalizeRows(s,belief,config.maxCandidates??48)
 return {frame,s,belief,candidates}
}

export function forwardAction(frame,candidate,config={}){
 const context=createDecisionContext(frame,config)
 if(!context)return {stage:'unavailable',reason:'frame'}
 const row=typeof candidate==='number'?context.candidates[candidate]:
   context.candidates.find(x=>x.action===candidate||(
     x.action.parameters?.key===candidate?.key&&
     x.action.parameters?.n===candidate?.n&&
     x.action.parameters?.deg===candidate?.deg))
 if(!row)return {stage:'unavailable',reason:'candidate'}
 const branches=responseSet(context.s,row.row,context.belief).map(response=>{
  const next=tacticalState(context.belief,context.s,row.row,response)
  const field=controlField(context.s,context.belief,next.corridor??[],config.uncertaintyTicks??0)
  next.controlField=field
  return {...response,nextBelief:next,value:valueVector(next,context.s,field)}
 })
 return {stage:'predicted',action:row.action,source:row.row,branches}
}

// Main entry. This is a pure planner call over a supplied decoded frame.
export function planFrame(frame,config={}){
 const context=createDecisionContext(frame,config)
 if(!context)return {stage:'unavailable',reason:'frame'}
 const {s,belief,candidates}=context
 const result=planAndOr(belief,{
  maxEvents:config.maxEvents??3,
  horizonTicks:config.horizonTicks??180,
  maxActions:config.maxActions??8,
  maxResponses:config.maxResponses??4,
  keyOf:(b,d,t)=>`${frame.tick}/${frame.selected}/${d}/${t}/${b.family??''}/${b.label??''}/${b.owner??''}/${b.possession??''}/${b.target?.join(',')??''}`,
  enumerate:()=>candidates.map(x=>x.action),
  responses:(b,action)=>{
   const row=candidates.find(x=>x.action.actor===action.actor&&x.action.parameters?.key===action.parameters?.key&&
     x.action.parameters?.n===action.parameters?.n&&x.action.parameters?.deg===action.parameters?.deg)
   return row?responseSet(s,row.row,b).map(response=>({...response,nextBelief:tacticalState(b,s,row.row,response)})):[]
  },
  evaluate:(next,meta)=>{
   const field=controlField(s,belief,next.corridor?.length?next.corridor:
     (next.target?[{at:next.target,time:next.time}]:[]),config.uncertaintyTicks??0)
   next.controlField=field
   const v=valueVector(next,s,field)
   return {lower:v,upper:v,terminal:!!next.terminal}
  },
  combineValue:composeStateValue
 })
 return {stage:'planned',tick:frame.tick,selected:frame.selected,belief,candidateCount:candidates.length,
   control:controlField(s,belief,[],config.uncertaintyTicks??0),policy:result.policy,explored:result.explored}
}

export {controlField,controlMarginBounds,valueVector,composeStateValue}


