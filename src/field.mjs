export function familyOf(z){
 if(!z)return 'none'
 if(z.secondary)return 'support'
 if(z.shot)return 'shot'
 if(z.kind==='Khống chế')return 'control'
 if(z.kind==='Áp sát')return 'press'
 if(z.kind==='Cắt tuyến'||z.kind==='Chặn cửa')return 'cover'
 if(z.kind==='Bọc lót')return 'support'
 if(z.kind==='Dẫn bóng')return 'carry'
 if(z.key==='C'||/Tạt|Chọc khe|bổng/.test(z.kind??''))return 'long-pass'
 if(z.key==='B')return 'pass'
 return 'other'
}

export function projectField(choices,s){
 const counts={},rows=choices.map((z,rank)=>{
  const kind=familyOf(z),to=z.to,progress=(to[1]-s.me.xy[1])*s.sign
  counts[kind]=(counts[kind]??0)+1
  const time=z.time??z.eta??0
  z.field={family:kind,rank,progress,margin:z.margin}
  return {kind,to,rank,progress,targetId:z.receiver??z.marker,margin:z.margin,
   cost:{time,regret:z.regret,slack:z.slack,miss:z.miss,turn:z.turnTicks},time,
   nextValue:z.floor??0,spaceValue:z.immediate??0,hardReject:[],executable:true}
 })
 const frontier=rows.slice(0,12).map(({kind,targetId,margin,progress})=>({kind,target:targetId,margin,progress}))
 return {counts,frontier,rows}
}
