import {predict,step} from './physics.mjs'
export const SIZE=2064, STRIDE=2072
export function decode(b,live=false){
  const i=o=>b.readInt32LE(o), h=o=>b.readInt16LE(o)
  if (b.length!==SIZE || i(116)!==0x3270ab15) throw Error('Khung dữ liệu sai định dạng')
  const players=Array.from({length:22},(_,id)=>{
    const o=128+88*id
    return {id,x:i(o),y:i(o+4),z:i(o+8),count:i(o+12),speed:i(o+20),
      vx:i(o+24),vy:i(o+28),vz:i(o+32),angle:h(o+38),team:b[o+44],slot:b[o+45],
      active:!(b[o+46]&1),mode:b[o+47],run:i(o+48),target:i(o+52),energy:i(o+56),
      attrs:b.subarray(o+60,o+68).toString('hex'),has:Boolean(b[o+72]&1),anim:h(o+74)}
  })
  const active=players.filter(p=>p.active)
  const selected=i(84), ball=Array.from({length:10},(_,j)=>i(8+j*4))
  const ok=i(88)===22 && b[75]===1 && players[selected]?.active &&
    selected===b[72]*11+b[73] && players.every(p=>p.team===Math.floor(p.id/11)&&p.slot===p.id%11) &&
    active.length>=2 && ball.every(v=>Math.abs(v)<1e7)
  const ground=live && i(92)>0 && i(92)<=8192 && i(96)>0 && i(96)<=8192?[i(92),i(96)]:undefined
  return {tick:i(0),phase:i(52),ball,ground,players,selected,ok:!!ok,count:active.length,
    owners:active.filter(p=>p.has).map(p=>p.id),att:!!b[74],mask:b[56],power:b[58],angle:h(60),
    mag:i(64),theta:i(68),touch:b[80]+2*b[81]+4*b[82],readUs:i(100),devUs:Number(b.readBigUInt64LE(120))}
}
export function quantile(values,q){
  const s=[...values].sort((a,b)=>a-b)
  return s.length?s[Math.max(0,Math.ceil(q*s.length)-1)]:0
}
export class Monitor {
  constructor(){this.reset()}
  reset(){
    this.last=null; this.prevTime=null; this.lastUnique=null;this.streak=0;this.deferred=false
    this.lastGap=0; this.epoch=0; this.gaps=0;this.rejected=0;this.missing=0;this.good=0
    this.intervals=[]; this.bestDelay=Infinity;this.residual=null
  }
  ingest(frame,ms,allowDeferral=false){
    const a=this.last, dt=a?frame.tick-a.tick:0
    const changed=[]
    const changedPhase=a && a.phase!==frame.phase
    const discontinuity=a && (dt<0||a.count!==frame.count||frame.devUs<a.devUs)
    if(discontinuity){this.intervals=[];this.bestDelay=Infinity;this.lastUnique=null}
    let aligned=true
    if(a)for(const p of frame.players){
      const old=a.players[p.id]
      if(p.active!==old.active || p.attrs!==old.attrs)changed.push(p.id)
      if(p.active && p.count-old.count!==dt)aligned=false
    }
    // A repeated tick may carry a phase or roster transition even at half-time.
    const repeated=a&&dt===0
    const interval=this.lastUnique===null?0:ms-this.lastUnique
    const transport=ms-frame.devUs/1000
    this.bestDelay=Math.min(this.bestDelay,transport)
    const backlog=Math.max(0,transport-this.bestDelay)
    const gap=a && (ms-this.prevTime>80 || interval>80 || backlog>80)
    // Quarantine at most one early global tick. Keep the previous accepted
    // snapshot as reference so the following tick must prove full catch-up.
    const deferred=this.deferred
    this.deferred=false
    if(allowDeferral&&!deferred&&!aligned&&dt===1&&a.ok&&frame.ok&&!gap&&
       !discontinuity&&!changedPhase&&!changed.length&&frame.phase===1&&
       frame.players.every(p=>!p.active||[0,1].includes(p.count-a.players[p.id].count))){
      this.deferred=true
      return {frame,ms,dt,changed,ready:false,usable:false,deferred:true,reason:'Chờ đồng bộ',
        diag:{epoch:this.epoch,interval,backlog,p95:0,hz:0,gaps:this.gaps,missing:this.missing,good:this.good,rejected:this.rejected+1}}
    }
    if(!repeated && dt>0 && interval>80){this.gaps++;this.lastGap=interval}
    if(dt>1 && !discontinuity)this.missing+=dt-1
    const reset=!a || discontinuity || changedPhase || changed.length || !aligned || !frame.ok || !a.ok || (deferred&&dt!==2)
    if(reset && (!a||a.ok||frame.ok||changedPhase||discontinuity))this.epoch++
    if(reset||interval>350)this.intervals=[]
    const usable=!reset && !gap && !repeated && frame.phase===1 && dt>0
    const prev=usable&&dt===1?a:null
    if(usable){
      this.good++; this.streak++
      if(interval>0)this.intervals.push(interval)
      if(this.intervals.length>120)this.intervals.shift()
    }else{this.streak=0;this.rejected++}
    if(!repeated || reset)this.lastUnique=ms
    const reason=!frame.ok?'Định danh':frame.phase!==1?'Chuyển pha':repeated?'Đứng nhịp':gap?'Trễ mẫu':
      reset?'Đồng bộ':this.streak<3?'Xác nhận':'Ổn định'
    const ready=usable&&this.streak>=3 && dt===1 && frame.mask===frame.touch
    const projection=usable?predict(frame,prev):null
    const expected=prev?step(prev.ball,prev.ground):null
    this.residual=expected?Math.hypot(...expected.slice(0,3).map((x,i)=>x-frame.ball[i])):null
    this.last=frame;this.prevTime=ms
    const hz=this.intervals.length*1000/(this.intervals.reduce((s,n)=>s+n,0)||1)
    return {frame,ms,dt,changed,ready,usable,reason,projection,recovered:deferred&&dt===2&&usable,
      diag:{hz,p95:quantile(this.intervals,.95),epoch:this.epoch,gaps:this.gaps,lastGap:this.lastGap,
        missing:this.missing,good:this.good,rejected:this.rejected,backlog,interval,residual:this.residual}}
  }
}
