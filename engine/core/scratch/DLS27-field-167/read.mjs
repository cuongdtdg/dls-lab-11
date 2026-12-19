export function order(p,j){
 if(j<0||j>=18)return null
 const o=144+j*20
 return [0,4,16].map(i=>p.u.readInt32LE(o+i))
}
export function tables(f){
 return [0,1].map(i=>Array.from({length:391},(_,j)=>f.head.readInt32LE(11520+1564*i+j*4)))
}
export const good=f=>f?.ok&&f.phase===1&&f.count===22
export const paired=(f,g)=>good(f)&&good(g)&&g.tick===f.tick+1&&f.players.every((p,i)=>p.count+1===g.players[i].count&&p.attrs===g.players[i].attrs)
