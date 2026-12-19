export function extended(f,x){const h=x.subarray(2064)
   f.head=h
   f.sign=[h.readInt32LE(),h.readInt32LE(4)]
   f.enabled=!!h[96]&&!h[97]
   f.bp=[0,1].map(i=>{const o=24+i*36;return {on:h[o],slot:h.readInt16LE(o+16),life:h.readInt32LE(o+20),n:h.readInt16LE(o+24)}})
   for(const p of f.players){
     const o=128+88*p.id,u=h.subarray(256+512*p.id,768+512*p.id),w=k=>u.readInt32LE(k),a=k=>[w(k),w(k+4)]
     p.raw=x.subarray(o+60,o+72);p.special=x[o+73]
     p.turn=x.readInt16LE(o+40);p.smooth=x.readInt16LE(o+42)
     p.delay=x.readUInt16LE(o+84);p.goal=[x.readInt32LE(o+76),x.readInt32LE(o+80)]
     p.u=u;p.D=u.readInt16LE(0);p.over=u.readInt16LE(2);p.task=u.readUInt16LE(20)
     p.point=a(28);p.pred=a(48);p.eta=w(68);p.end=a(96);p.vel=a(104)
     p.blend=u.readInt16LE(122);p.old=a(124);p.drift=a(132)
   }
   return f
 }
 
