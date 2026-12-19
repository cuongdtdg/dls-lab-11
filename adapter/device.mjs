import {spawn,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
const run=promisify(execFile)
const serial=process.env.LDLAB_SERIAL||'emulator-5554'
const exe=process.env.LDLAB_ADB||'D:\\LDPlayer\\LDPlayer9\\adb.exe'
const pkg='com.firsttouchgames.dls7'
const args=['-s',serial]
const adb=async (...cmd)=>(await run(exe,[...args,...cmd],{windowsHide:true,timeout:5500,maxBuffer:1024*1024})).stdout.trim()
const shell=cmd=>adb('shell',cmd)
const open=(...cmd)=>spawn(exe,[...args,...cmd],{windowsHide:true,stdio:['pipe','pipe','pipe']})
export async function focused(){
  const line=await shell('dumpsys window windows | grep mCurrentFocus')
  return line.includes(pkg+'/')
}
export async function inspect(){
  if(!/^(emulator-\d+|127\.0\.0\.1:\d+)$/.test(serial))throw Error('Chỉ hỗ trợ giả lập cục bộ')
  const pid=await shell('pidof '+pkg)
  if(!/^\d+$/.test(pid))throw Error('Chờ DLS đang chạy')
  const [version,abi,map,size,input]=await Promise.all([
    shell('dumpsys package '+pkg+' | grep version'), shell('getprop ro.product.cpu.abi'),
    shell('su -c "grep libDLS27.so /proc/'+pid+'/maps | head -1"'),
    shell('wm size'),shell('getevent -lp /dev/input/event2')])
  if(!/versionCode=167\b/.test(version)||!version.includes('versionName=27.020')||abi!=='x86_64')
    throw Error('Chỉ hỗ trợ DLS 27.020 (167) trên LDPlayer x86_64')
  const m=map.match(/^([0-9a-f]+)-[0-9a-f]+\s+r...\s+0+\s+.*\/lib\/arm64\/libDLS27\.so$/m)
  if(!m || !map.includes(pkg))throw Error('Chưa tìm thấy thư viện ARM64 hoặc thiếu quyền đọc')
  const touch=size.endsWith('1280x720') && /POSITION_X.*max 1279/.test(input) && /POSITION_Y.*max 719/.test(input)
  return {pid,base:parseInt(m[1],16),serial,touch}
}
export {shell,open,adb,pkg}
