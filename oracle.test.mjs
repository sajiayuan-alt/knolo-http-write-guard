import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,copyFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {decide} from './evidence.mjs'
import {axes, inspectAgainst} from './oracle.mjs'
const root=dirname(fileURLToPath(import.meta.url))
test('independent finite scenario matrix checks decisions, including negative categories',()=>{
 const result=inspectAgainst(decide)
 console.log('ORACLE '+JSON.stringify(result))
 assert.equal(result.checked,Object.values(axes).reduce((n,a)=>n*a.length,1))
 assert.equal(result.mismatches,0,JSON.stringify(result.examples))
 for(const decision of ['HOLD','DONE','RECONCILE','REFRESH','WAIT','RETRY'])assert(result.actualCounts[decision]>0)
})
const mutants=[
 ['unprotected-mutation-loses-gate','policy.mjs','&& !guarded && !dedup)','&& false)'],
 ['weak-tag-accepted','policy.mjs','/^"[!#-~]*"$/.test(token)','true'],
 ['retry-at-deadline-allowed','policy.mjs','earliest >= e.deadline','earliest > e.deadline'],
 ['retry-at-key-expiry-allowed','policy.mjs','earliest >= e.keyExpiresAt','earliest > e.keyExpiresAt'],
 ['non-authoritative-confirmation','evidence.mjs','||observation.authoritative!==true))','))']
]
for(const [label,file,from,to] of mutants)test('independent model detects mutant: '+label,async()=>{
 const dir=mkdtempSync(join(tmpdir(),'knolo-oracle-mutation-'))
 try{
   for(const f of ['policy.mjs','evidence.mjs','input-data.mjs'])copyFileSync(join(root,f),join(dir,f))
   const src=readFileSync(join(dir,file),'utf8')
   assert(src.includes(from),'mutant target not found')
   writeFileSync(join(dir,file),src.replace(from,to))
   const m=await import(pathToFileURL(join(dir,'evidence.mjs')).href)
   const result=inspectAgainst(m.decide,true)
   assert(result.mismatches>0,JSON.stringify(result))
   console.log('MUTANT '+JSON.stringify({label,...result.examples[0]}))
 }finally{rmSync(dir,{recursive:true,force:true})}
})
