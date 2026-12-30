import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,cpSync,mkdtempSync,rmSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {guard} from './guard.mjs'
import {digest,describe} from './evidence.mjs'
const here=dirname(fileURLToPath(import.meta.url))
const original=describe({scopeDigest:digest('synthetic-tenant|synthetic-principal|semantics-v1'),id:'opA',target:'https://example.invalid/orders',method:'POST',body:'fictional'})
const input={original,candidate:original,observation:{operation:original,at:1000,status:null,outcome:'unknown'},
 budget:{now:1000,deadline:2000,remaining:1}}
test('host obtains bound verified rule references but no authorization',()=>{
 const out=guard(input)
 assert.equal(out.decision,'RECONCILE')
 assert.equal(out.knowledgeVerified,true)
 assert.equal(out.remoteOutcomeVerified,false)
 assert.equal(out.executionAuthorized,false)
 assert.deepEqual(out.rules.map(r=>r.rule),['ambiguity','handoff'])
})
function altered(fn){
 const dir=mkdtempSync(join(tmpdir(),'http-guard-negative-'))
 try{cpSync(join(here,'proof'),dir,{recursive:true});fn(dir);const out=guard(input,dir)
  assert.equal(out.decision,'HOLD');assert.equal(out.knowledgeVerified,false);assert.deepEqual(out.rules,[])}
 finally{rmSync(dir,{recursive:true,force:true})}
}
test('substituting a different correctly verified receipt cannot satisfy the intended rule',()=>altered(dir=>{
 cpSync(join(dir,'conditional.receipt.json'),join(dir,'ambiguity.receipt.json'))
}))
test('altering a receipt query fails closed',()=>altered(dir=>{
 const f=join(dir,'ambiguity.receipt.json'),o=JSON.parse(readFileSync(f));o.receipt.query='not the pinned rule';writeFileSync(f,JSON.stringify(o))
}))
test('altering a returned object fails closed',()=>altered(dir=>{
 const f=join(dir,'ambiguity.receipt.json'),o=JSON.parse(readFileSync(f));o.receipt.returned[0].objectId='sha256-'+'0'.repeat(64);writeFileSync(f,JSON.stringify(o))
}))
test('one altered image byte fails closed',()=>altered(dir=>{
 const f=join(dir,'skills.v5'),b=readFileSync(f);b[100]^=1;writeFileSync(f,b)
}))
test('throttled unknown mutation adds timing guide, but cannot authorize resend',()=>{
 const x={...input,observation:{...input.observation,status:429,retryAfter:'5'}}
 const out=guard(x)
 assert.equal(out.decision,'RECONCILE')
 assert.equal(out.knowledgeVerified,true)
 assert.equal(out.executionAuthorized,false)
 assert.ok(out.rules.some(r=>r.rule==='throttle'))
})
