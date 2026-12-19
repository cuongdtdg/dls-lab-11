import fs from 'node:fs'
export const groups=fs.readFileSync(new URL('../DLS27-doi-chieu-hoat-anh.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1).map(r=>r.split(',')[2])
