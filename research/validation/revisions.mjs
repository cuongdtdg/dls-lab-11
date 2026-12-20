import {registerHooks} from 'node:module'
import {execFileSync} from 'node:child_process'
import {basename} from 'node:path'
const revisions=['ff1a3d1','29160c0','8392cde','4e0578b','fe85008','b87db3a','acb7adb']
const own=/\/(decision-core|forward-(events|state|kick))-14\.mjs$/
registerHooks({
 resolve(spec,ctx,next){
  const r=next(spec,ctx)
  if(ctx.parentURL?.includes('?rev=')&&own.test(r.url))
   return {...r,url:r.url+new URL(ctx.parentURL).search}
  return r
 },
 load(url,ctx,next){
  const u=new URL(url),rev=u.searchParams.get('rev')
  if(!revisions.includes(rev)||!own.test(u.pathname))return next(url,ctx)
  return {format:'module',source:execFileSync('git',['show',rev+':src/'+basename(u.pathname)],{encoding:'utf8'}),shortCircuit:true}
 }
})
export async function model(rev){
 if(rev!=='current'&&!revisions.includes(rev))throw Error('unrecognized revision')
 const suffix=rev==='current'?'':'?rev='+rev
 return import('../../src/decision-core-14.mjs'+suffix)
}
export function sample(selected,n=12){
 const rows=[]
 for(let i=0;i<n;i++)for(const role of ['ours','opponent','free']){
  const pool=['contact','lab1','lab11'][i%3]
  const xs=selected.filter(r=>r.pool===pool&&r.role===role)
  rows.push(xs[Math.floor((Math.floor(i/3)+.5)*xs.length/Math.ceil(n/3))])
 }
 return rows
}

