import fs from 'node:fs'
// A busy dashboard reader on Windows must not terminate the control loop.
// Only tolerate transient errors at the atomic publication boundary.
export function publish(file,payload,io=fs){
 io.writeFileSync(file('latest.tmp'),JSON.stringify(payload))
 try{io.renameSync(file('latest.tmp'),file('latest.json'));return true}
 catch(e){
  if(!['EPERM','EACCES','EBUSY'].includes(e.code))throw e
  return false
 }
}
