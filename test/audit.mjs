import fs from 'node:fs'
const p='evidence/replay11.json'
if(!fs.existsSync(p))throw Error('Chưa có evidence/replay11.json. Chạy npm run replay11 trước.')
const x=JSON.parse(fs.readFileSync(p)),s=x.stats
if(s.finiteErrors!==0)throw Error(`Có ${s.finiteErrors} giá trị không hữu hạn`)
if(s.frames!==7423)throw Error(`Số frame replay bất ngờ ${s.frames}`)
if(s.boundaryBrake<=0)throw Error('Không phát hiện nhánh phanh biên')
if(s.depth2<=0)throw Error('Không phát hiện continuation độ sâu 2')
console.log(JSON.stringify({ok:true,frames:s.frames,boundaryBrake:s.boundaryBrake,contactDirect:s.contactDirect,depth2:s.depth2},null,1))
