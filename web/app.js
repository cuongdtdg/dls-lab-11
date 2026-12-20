const $=id=>document.getElementById(id),text=(id,v)=>$(id).textContent=v
const canvas=$('pitch'),ctx=canvas.getContext('2d'),W=1440,H=984,L=12
const fmt=v=>v==null?'—':Number(v).toFixed(1),id=x=>x==null?'—':'#'+x
const stages={carry:'Tấn công',defend:'Phòng thủ',pending:'Lệnh chờ',locked:'Đang đá',incoming:'Bóng tới',loose:'Bóng tự do',wait:'Chờ vào sân'}
let data,layer='control',chosen=0,playing=false,timer=0,token,seq=0,busy=false
const xy=([x,y])=>[W/2+data.sign*y*L,H/2-data.sign*x*L]
function line(a,b,c,width,dash=[]){ctx.strokeStyle=c;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();ctx.setLineDash([])}
function circle(x,y,r,col,edge,w=2){
 ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2)
 if(col){ctx.fillStyle=col;ctx.fill()}
 if(edge){ctx.lineWidth=w;ctx.strokeStyle=edge;ctx.stroke()}
}
function draw(){
 if(!data)return
 const c=ctx,m=data.map,p=data.plan
 c.fillStyle='#142e33';c.fillRect(0,0,W,H)
 for(let i=0;i<12;i++){c.fillStyle=i%2?'#1b4340':'#1b3c3d';c.fillRect(36+i*114,36,114,912)}
 if(m&&layer!=='plain'){
  const w=1368/m.cols,h=912/m.rows
  m.values.forEach(([u,v,val],i)=>{
   const d=m.horizon?v:u,uncertain=u*v<=0||Math.abs(d)<15
   c.fillStyle=layer==='control'?(d>0?'#1bac83':'#ec625b'):layer==='value'?'#ffe08c':layer==='counter'?'#ff5962':'#feab61'
   c.globalAlpha=layer==='control'?.57*Math.tanh(Math.abs(d)/55):layer==='value'?Math.min(.95,Math.sqrt(val)*1.4):layer==='counter'?Math.min(.95,Math.sqrt(m.values[i][7])*1.4):uncertain?.68:.09
   c.fillRect(36+w*(i%m.cols),36+h*(data.sign===1?m.rows-1-Math.floor(i/m.cols):Math.floor(i/m.cols)),w+1,h+1)
  });c.globalAlpha=1
 }
 const white='#e1efedbb'
 c.lineWidth=3;c.strokeStyle=white;c.strokeRect(36,36,1368,912)
 line([720,36],[720,948],white,3);circle(720,492,116,null,white,3);circle(720,492,5,white)
 for(const side of [1,-1]){
  const x=720-side*684
  c.strokeStyle=white;c.lineWidth=3;c.strokeRect(x,231,side*216,522);c.strokeRect(x,368,side*72,248)
  c.strokeRect(x,444,-side*25,96);circle(x+side*144,492,5,white)
  const a=side===1?0:Math.PI
  c.beginPath();c.arc(x+side*144,492,116,a-.9,a+.9);c.stroke()
 }
 const sel=data.players.find(q=>q.id===data.sel),z=p?.choices?.[chosen]
 if(sel&&z?.to){
  const start=xy([sel.x,sel.y]),end=xy(z.to)
  line(start,end,'#f3f9fc',4,[12,10]);circle(...end,13,'#10192399','#fff',3)
  if(z.aimPoint){
   const aim=xy(z.aimPoint)
   circle(...aim,9,null,'#ffcb72',3)
   line(aim,end,'#ffcb72',2,[3,4])
  }
  if(z.secondary){
   const helper=data.players.find(q=>q.id===z.helper)
   if(helper)line(xy([helper.x,helper.y]),xy(data.ball),'#5be2b4',4,[6,6])
  }
  if(z.chain){
   let last=end
   for(const move of z.chain){
    const dest=xy(move.to)
    line(last,dest,'#ffcd76',5,[9,6])
    circle(...dest,14,'#102329','#ffcd76',3)
    last=dest
   }
  }
 }
 function path(arr,color){
  if(!arr?.length)return
  for(let i=1;i<arr.length;i++)line(xy(arr[i-1]),xy(arr[i]),color,4,[7,4])
 }
 if(p?.threats)for(const t of p.threats.slice(0,3))line(xy(data.ball),xy(t.to),'#ff967fa8',3,[8,10])
 path(p?.ball,'#f8d976');path(z?.preview,'#c6bdff')
 for(const a of data.players){
  const [x,y]=xy([a.x,a.y]),own=a.team===data.me
  line([x,y],xy([a.x+a.vx*20,a.y+a.vy*20]),'#f1fffbbb',4)
  if(data.owners.includes(a.id))circle(x,y,28,null,'#ffde76',4)
  if(data.sel===a.id){
   circle(x,y,34,null,'white',3)
   c.fillStyle='#fff';c.beginPath();c.moveTo(x-11,y-54);c.lineTo(x+11,y-54);c.lineTo(x,y-39);c.fill()
  }
  circle(x,y,20,own?'#5be2b4':'#ff9687','#0c232a',3)
  c.font='bold 21px Segoe UI';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#0a2728';c.fillText(a.id,x,y)
 }
 if(z?.chain){
  c.font='bold 19px Segoe UI';c.textAlign='center';c.textBaseline='middle'
  ;[z.to,...z.chain.map(q=>q.to)].forEach((at,i)=>{
    const [x,y]=xy(at),v=y<70?y+35:y-35
    circle(x,v,15,i?'#ffcd76':'white','#102329',2)
    c.fillStyle='#102329';c.fillText(i+1,x,v)
  })
 }
 const [x,y]=xy(data.ball);circle(x,y,10,'#ffe085','#201c13',3)
}
function choices(){
 const a=data.plan?.choices||[],v=a[0]
 const p=data.plan
 $('decision').innerHTML=v?''
 :'<b>Đang chờ pha thi đấu</b>'
 if(v)$('decision').innerHTML='<div class="eyebrow">'+(v.safe&&!v.uncertain?'CÓ CƠ SỞ':v.safe===false?'RỦI RO':'ƯỚC LƯỢNG')+'</div><strong>'+v.kind+(v.receiver!=null?' → '+id(v.receiver):'')+'</strong><p>'+v.reason+'</p>'+fmt(v.deg)+'° · '+(v.key||(v.secondary?'Hỗ trợ':'Joystick'))+(v.n?' · '+v.n+' tick':'')
 $('choices').innerHTML=a.map((x,i)=>'<button class="option '+(i===chosen?'active':'')+'" data-choice="'+i+'"><i>'+(x.key||(x.secondary?'Ⅱ':'↗'))+'</i><div><b>'+x.kind+(x.receiver!=null?' '+id(x.receiver):'')+'</b><small>'+fmt(x.deg)+'° · '+x.reason+'</small></div><span class="'+(x.margin>0?'pos':'neg')+'">'+(x.margin>0?'+':'')+(x.margin??'—')+'</span><span>'+(x.regret==null?'—':x.regret.toFixed(4))+'</span></button>').join('')
 const z=a[chosen],parts=[]
 const gate=data.live?.gate
 if(gate)parts.push(gate.accepted?'Đã nhận kế hoạch nhanh · '+fmt(gate.age)+' ms':'Đã loại kế hoạch · '+gate.why)
 const tactics={finish:'Dứt điểm',drive:'Dẫn bóng',evade:'Thoát áp sát',receive:'Đón bóng',advance:'Triển khai',recycle:'Tổ chức lại',press:'Áp sát',cover:'Bọc lót',support:'Gọi hỗ trợ'}
 if(p.planner==='incremental'){
  parts.push((p.guided?'Tính lại từ mục tiêu':'Vòng nhanh tự chọn')+' · '+(tactics[p.tactic]??p.stage))
  if(p.goal)parts.push('Gợi ý '+p.goal.family+(p.goal.receiver!=null?' → '+id(p.goal.receiver):'')+' · tick '+p.goal.tick+' đến trước '+p.goal.until)
  if(p.declined)parts.push('Bỏ gợi ý · '+p.declined)
  if(!data.live)parts.push('Hai vòng trên cùng mẫu phát lại')
 }
 if(p.intent)parts.push((p.intent.retained?'Tiếp tục · ':'')+p.intent.why+(p.intent.since!=null?' · từ tick '+p.intent.since:''))
 if(z?.space)parts.push('Giá trị '+z.space.value.toFixed(4)+' · phản công '+z.space.loss.toFixed(4)+' · xoay còn '+z.space.turn+' tick · dư sau xoay '+z.space.turnDebt.map((v,i)=>z.slack[i]-z.space.turn).join('/'))
 if(z?.support)parts.push('Áp sát '+z.pressure+' · hỗ trợ '+z.second+' tick · '+z.support.phase)
 if(z?.payoff){
  if(data.plan.threats){
   const i=z.payoff.indexOf(z.floor)
   parts.push('Nguy cơ cao nhất · '+id(data.plan.threats[i].id)+' · '+(-z.floor).toFixed(4))
   if(z.secondary)parts.push('Dự kiến gọi '+id(z.helper)+' · mất che '+(z.exposed.map(id).join(', ')||'—'))
  }else parts.push('Δ theo lộ trình '+z.payoff[0].toFixed(4)+' · đổi nhiệm vụ '+z.payoff[1].toFixed(4)+' · vượt '+(z.lines??0)+' người')
  parts.push('Mất cơ hội tối đa '+z.regret.toFixed(4))
 }
 if(z?.shot&&z.yaw&&Number.isFinite(z.height)){
  parts.push('Qua vạch x '+z.to[0].toFixed(2)+' · cao '+z.height.toFixed(2)+' · dư góc '+z.yaw.reserve.toFixed(1)+'°')
  parts.push('Thử lệch lệnh '+(z.stress?.filter(r=>r.ok).length??0)+'/'+(z.stress?.length??0)+' · '+(z.narrow?'Sát thủ môn':z.gk?'Có thể bị cản':'Ngoài tầm mẫu'))
 }
 if(z?.receiver!=null)parts.push('Đích '+(z.target!=null?id(z.target):'tạt')+' · hỗ trợ '+(z.assist!=null?id(z.assist):'—')+' · chạm '+id(z.receiver))
 if(z?.continuity)parts.push('Giữ mục tiêu qua hai lần tính')
 if(z?.gap!=null)parts.push('Cự ly che '+z.gap.toFixed(2)+' · cần '+Math.round(z.amount*100)+'%')
 $('route').hidden=!z?.chain
 if(z?.chain){
  const moves=[{kind:z.kind,id:z.receiver??p.id,t:z.time},...z.chain]
  $('route').innerHTML='<div class="row"><b>'+(z.objective??'Kế hoạch')+'</b><span> Dự kiến · chỉ thực thi bước 1</span></div><div class="sequence">'+moves.map((m,i)=>'<div><i>'+(i+1)+'</i> '+m.kind+' '+id(m.id)+'<small>+'+m.t+' tick</small></div>').join('')+'</div>'
 }
 if(z?.net!=null)parts.push('Tiến dọc sân '+fmt(z.progress)+' → '+fmt(z.net))
 if(z?.cycle)parts.push('Quay lại vị trí đã qua')
 if(p.campaign)parts.push('Kế hoạch từ #'+p.campaign.src+' · '+p.campaign.reason+' · '+p.campaign.legs.map(q=>q.kind+' #'+q.id).join(' → '))
 if(p.checks)parts.push('Thử lệch thời điểm chạm · '+p.checks.accepted+'/'+p.checks.tested+' qua cả hai phía')
 if(p.strategy)parts.push('Đã xét '+p.strategy.visited+' bước tiếp nối')
 if(p.advisor)parts.push('Incremental · '+(p.advisor.tier||'—')+' · '+(p.advisor.expansions??0)+' lượt · '+(p.advisor.open??0)+' node mở · '+(p.advisor.reusedRoot?'giữ cây':'root mới'))
 const interval=p.advisor?.interval??p.search?.interval
 if(interval)parts.push('Khoảng giá trị chiến thuật '+fmt(interval.lower)+' → '+fmt(interval.upper))
 if(p.advisor?.defense?.supportBlock==='helper-too-late')parts.push('Người hỗ trợ dự kiến đến muộn · '+p.advisor.defense.second+' tick')
 if(p.advisor?.fault)parts.push('Luồng chiến thuật tạm ngưng')
 else if(p.advisor?.age!=null)parts.push('Gợi ý cách '+p.advisor.age+' tick')
 if(p.field?.rejected)parts.push('Loại '+Object.values(p.field.rejected).reduce((n,x)=>n+x,0)+' lệnh')
 if(z?.waitSupport)parts.push('Chờ xác nhận để gọi lại hỗ trợ')
 if(data.plan.cut)parts.push('Chưa duyệt hết lệnh đầu')
 text('note',parts.join(' / ')||'Tím là đường dự kiến, vàng là quỹ đạo bóng tự do.')
}
const mini=(l,r)=>'<div class="mini">'+l+'<strong>'+r+'</strong></div>'
function render(d){
 if(!d?.players)return
 data=d;chosen=Math.min(chosen,Math.max(0,d.plan.choices.length-1))
 const p=d.plan,live=d.live
 text('tick',d.tick);text('owner',d.owners.map(id).join(', ')||'Tự do');text('selected',id(d.sel));text('cost',fmt(p.ms)+' ms')
  text('stage',stages[p.stage]);text('state',live?(d.connected?'Trực tiếp':d.session?'Chờ pha':'Đã dừng'):'Phát lại')
 text('mode','DLS 27.020   /   '+d.count+' CẦU THỦ   /   PHA '+d.phase)
 if(live&&d.session&&p?.planner)$('planner').value=p.planner
 if(!live){$('seek').max=d.n-1;$('seek').value=d.i}
 text('counter',live?(d.connected?'Đang nhận':'Khung cuối'):(d.i+1)+' / '+d.n)
 $('stop').hidden=!live||!d.session
 $('start').hidden=list.demo||live&&!!d.session
 const u=d.input
 $('input').innerHTML=mini('Joystick',fmt(u.angle)+'° · '+Math.round(u.mag*100)+'%')+Object.entries(u.q).map(([k,q])=>mini('<i class="'+(q.held?'pressed':'')+'">'+k+'</i> '+(q.held?'Đang giữ':q.left?'Đang chờ':'Đã nhả'),'Lực '+q.power+' · '+q.left+' tick')).join('')
 $('arrival').innerHTML=(p.arrival||[]).map(q=>mini(id(q.id)+' · nhiệm vụ '+q.task,(q.k===390?'≥390':q.k)+' tick')).join('')||'Chưa có lịch'
 const s=d.players.find(x=>x.id===d.sel)
 const ex=live?.execution
 const executionLabels={off:'Đã ngắt',kick:'Đã mở KICK',buffered:'Đã vào hàng đợi',charging:'Đang tích lực',support:'Gọi hỗ trợ',press:'Đang áp sát',release:'Chờ nhả',aiming:'Chỉnh hướng',idle:'Tự do'}
 const status=ex?mini('Thực thi · '+ex.tick,executionLabels[ex.stage]??'—')+mini('Mẫu / tiếp xúc',ex.quality+' / '+(ex.due??'—')):''
 $('events').innerHTML=live?mini('Khớp / quá hạn',live.stats.matched+' / '+live.stats.timeout)+status+live.recent.slice(0,ex?2:4).map(x=>mini(x[0]+' · '+x[1],x[2]??'')).join(''):
 mini('Hoạt ảnh',(s?.group||'—')+' '+(s?.clip??''))+mini('Độ cao bóng',fmt(d.ball[2])+' Q')+mini('Lịch tiếp xúc',p.schedules?.map(q=>id(q.id)+' +'+(q.due-d.tick)).join(', ')||'—')+mini('Nguồn','Replay · không gửi lệnh')
 choices();draw()
}
async function load(i,tick){
 const request=++seq,source=$('source').value,live=source==='live'
 busy=true
 try{
  const planner=$('planner').value
  const path=live?'/live':'/frame?name='+encodeURIComponent(source)+'&planner='+planner+'&h='+$('horizon').value+'&'+(tick?'tick='+tick:'i='+i)
  const d=await fetch(path).then(x=>x.json())
  if(request!==seq)return
  if(d.error)throw Error(d.error)
  text('message',d.players?'':'Đang chờ dữ liệu…')
  $('stop').hidden=!live||!d.session
  $('planner').disabled=live&&!!d.session
  if(d.players)render(d)
  else text('state',d.session?'Chờ pha':'Đã dừng')
 }catch(e){text('message',e.message)}finally{if(request===seq)busy=false}
}
function pause(){playing=false;text('play','▶')}
function change(tick){
 pause();chosen=0;const live=$('source').value==='live'
 for(const el of ['play','seek','back','next','speed','horizon'])$(el).disabled=live
 $('stop').hidden=!live
 $('samples').hidden=live||!list.tapes.includes('g6')
 load(0,tick??($('source').value==='j4'?35947:null))
}
$('source').onchange=()=>change()
$('planner').onchange=()=>{if($('source').value!=='live')load(data?.i??0)}
$('samples').onclick=e=>{if(e.target.dataset.tick){$('source').value=e.target.dataset.name||'g6';change(Number(e.target.dataset.tick))}}
$('start').onclick=async()=>{
 $('start').disabled=true;text('message','Đang khởi động phiên ngoại tuyến…')
 try{
  const r=await fetch('/start?mode=offline22&seconds=300&planner='+encodeURIComponent($('planner').value),{method:'POST',headers:{'X-Session':token}}).then(x=>x.json())
  if(!r.ok)throw Error(r.error||'Không khởi động được')
  $('source').value='live';change();text('message','Đã yêu cầu tự chơi. Game phải đang ở Exhibition ngoại tuyến.')
 }catch(e){text('message',e.message)}finally{$('start').disabled=false}
}
$('layers').onclick=e=>{
 if(!e.target.dataset.layer)return
 layer=e.target.dataset.layer
 for(const a of $('layers').children)a.classList.toggle('active',a===e.target)
 $('gradient').hidden=layer!=='control'
 text('unit',({value:'Vàng · cơ hội tấn công',counter:'Đỏ · nguy hiểm khi mất bóng',risk:'Cam · biên hẹp / bất đồng',plain:'',control:'Lợi thế thời gian'})[layer]);draw()
}
$('choices').onclick=e=>{const a=e.target.closest('button');if(a){chosen=+a.dataset.choice;choices();draw()}}
$('seek').oninput=()=>{pause();load(+$('seek').value)}
$('horizon').onchange=()=>load(data?.i||0)
for(const [k,dt] of [['back',-1],['next',1]])$(k).onclick=()=>{pause();if(data)load(Math.min(data.n-1,Math.max(0,data.i+dt)))}
$('play').onclick=()=>{if(playing)return pause();playing=true;timer=performance.now();text('play','Ⅱ')}
$('stop').onclick=async()=>{await fetch('/stop',{method:'POST',headers:{'X-Session':token}});text('message','Đã yêu cầu dừng.')}
canvas.onpointermove=e=>{
 if(!data?.map)return
 const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*W/r.width,y=(e.clientY-r.top)*H/r.height
 const [u,v]=[(492-y)/L*data.sign,(x-720)/L*data.sign],m=data.map,i=Math.floor((x-36)/1368*m.cols),j=Math.floor((u+38)/76*m.rows)
 if(i<0||i>=m.cols||j<0||j>=m.rows){$('tip').hidden=true;return}
 const [a,b,val,l,o,t,k]=m.values[j*m.cols+i]
 const near=data.players.find(p=>Math.hypot(p.x-u,p.y-v)<2)
 text('tip',(near?id(near.id)+' · '+near.group+' · Task '+near.task+'\n':'')+'X '+fmt(u)+'   Y '+fmt(v)+'\nMình '+id(l)+' · '+t+'t     Đối thủ '+id(o)+' · '+k+'t\nBiên '+a+' / '+b+'t   ·   Giá trị '+val.toFixed(3))
 const tip=$('tip');tip.hidden=false;tip.style.left=Math.max(0,Math.min(r.width-tip.offsetWidth,e.offsetX+10))+'px';tip.style.top=Math.max(0,Math.min(r.height-tip.offsetHeight,e.offsetY+12))+'px'
}
canvas.onpointerleave=()=>$('tip').hidden=true
const list=await fetch('/list').then(r=>r.json());token=list.token
if(list.demo)$('start').hidden=true
else $('source').add(new Option('LDPlayer · theo dõi','live'))
for(const n of list.tapes)$('source').add(new Option('Replay · '+n.toUpperCase(),n))
$('source').value=list.session||!list.tapes.length?'live':list.tapes.includes('j4')?'j4':list.tapes[0]
change()
setInterval(()=>{
 if(busy)return
 if($('source').value==='live'){if(performance.now()-timer>110){timer=performance.now();load()}return}
 if(!playing||!data)return
 const dt=(performance.now()-timer)*.06*Number($('speed').value)
 if(dt>=1){
  timer+=Math.floor(dt)/(.06*Number($('speed').value))
  if(data.i>=data.n-1)return pause()
  load(Math.min(data.n-1,data.i+Math.floor(dt)))
 }
},25)
