import {inspect,focused,adb,shell,open,pkg} from './device.mjs'
import {fileURLToPath} from 'node:url'
import {randomBytes,createHash} from 'node:crypto'
import fs from 'node:fs'
const su=cmd=>shell('su -c "'+cmd+'"')
export class Offline{
 constructor(){
  this.path='/data/local/tmp/lab05_'+randomBytes(6).toString('hex')
  this.rules=[];this.files=[];this.ok=false
 }
 async verify(){
  if(!await focused()||await shell('pidof '+pkg)!==this.info.pid)throw Error('DLS mất focus hoặc đổi phiên')
  for(const tool of ['iptables','ip6tables']){
   const first=await su(tool+' -S OUTPUT | head -2')
   if(!this.matches(first,tool))throw Error('Không xác nhận chặn mạng '+tool)
  }
  this.checked=performance.now()
 }
 matches(text,tool){
  const rule=text.split(/\r?\n/)[1]
  return rule===this.rule||rule===this.rule+' --reject-with '+(tool==='iptables'?'icmp':'icmp6')+'-port-unreachable'
 }
 async connect(){
  this.info=await inspect()
  if(!this.info.touch||!await focused())throw Error('Cần DLS ở trước, cảm ứng 1280×720')
  const uid=(await shell('cmd package list packages -U '+pkg)).match(/^package:com\.firsttouchgames\.dls7 uid:(\d+)$/m)?.[1]
  if(!(Number(uid)>=10000))throw Error('Không xác định UID')
  const filter='OUTPUT -m owner --uid-owner '+uid+' -j REJECT'
  this.rule='-A '+filter
  for(const tool of ['iptables','ip6tables']){
   const old=await su(tool+' -S OUTPUT')
   if(this.matches(old,tool))continue
   if(!old.startsWith('-P OUTPUT')||old.includes(this.rule))throw Error('Quy tắc mạng có sẵn không tương thích')
   await su(tool+' -I '+filter)
   this.rules.push(tool+' -D '+filter)
  }
  await this.verify()
  for(const [name,suffix] of [['pad-x64','r'],['relay-x64','t']]){
   const src=fileURLToPath(new URL('../native/'+name,import.meta.url)),dst=this.path+suffix
   const hash=createHash('sha256').update(fs.readFileSync(src)).digest('hex')
   await adb('push',src,dst)
   this.files.push(dst)
   if(!(await shell('chmod 700 '+dst+' && sha256sum '+dst)).startsWith(hash))throw Error('Sai mã quan sát')
  }
  await this.verify()
  this.ok=true
  return this.info
 }
 read(){return open('exec-out',"su -c 'stty raw 2>/dev/null; exec "+this.path+"r "+this.info.pid+" "+this.info.base+"'")}
 writable(){return this.ok&&performance.now()-this.checked<1500}
 input(lost){
  if(!this.writable())throw Error('Mất điều kiện ngoại tuyến')
  const p=open('shell','-T',this.path+'t')
  p.stdout.resume();p.stderr.resume()
  let closed=false
  const timer=setInterval(()=>{if(!this.writable())return fail();if(p.stdin.writable)p.stdin.write('0000000000000000')},50)
  function fail(){if(closed)return;closed=true;clearInterval(timer);p.stdin.end();lost()}
  p.on('error',fail);p.stdin.on('error',fail);p.on('close',fail)
  return {send:b=>{if(closed||!p.stdin.writable)throw Error('Relay đóng');p.stdin.write(b.toString('hex'))},
   close:()=>{closed=true;clearInterval(timer);p.stdin.end()}}
 }
 async close(){
  this.ok=false
  const failed=[]
  for(const path of this.files.splice(0))await shell('rm -f '+path).catch(()=>failed.push(path))
  for(const cmd of this.rules.splice(0).reverse())await su(cmd).catch(()=>failed.push(cmd))
  if(failed.length)throw Error('Kiểm tra dọn phiên '+failed.join(' / '))
 }
}
