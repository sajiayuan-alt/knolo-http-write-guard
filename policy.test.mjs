import {test} from 'node:test'
import assert from 'node:assert/strict'
import {assess} from './policy.mjs'
const base={method:'POST',outcome:'unknown',status:null,now:1000,deadline:2000,remaining:1}
const guarded={method:'PUT',samePayload:true,sameTarget:true,conditionalSupported:true,originalTag:'"v1"',currentTag:'"v1"'}
const dedup={dedupContract:true,sameKey:true,samePayload:true,sameTarget:true,keyExpiresAt:1900}
const cases=[
 ['timeout ambiguous POST',{},'RECONCILE'],
 ['authoritative confirmation',{outcome:'confirmed',status:200},'DONE'],
 ['contradictory confirmation',{outcome:'conflict'},'HOLD'],
 ['unsafe POST with new key',{...dedup,sameKey:false},'RECONCILE'],
 ['expired key',{...dedup,keyExpiresAt:1000},'RECONCILE'],
 ['identical protected POST',dedup,'RETRY'],
 ['conditional PUT',guarded,'RETRY'],
 ['stale PUT',{...guarded,currentTag:'"v2"'},'RECONCILE'],
 ['weak tag',{...guarded,originalTag:'W/"v1"',currentTag:'W/"v1"'},'RECONCILE'],
 ['wildcard cannot protect version',{...guarded,originalTag:'*',currentTag:'*'},'RECONCILE'],
 ['unsupported conditional',{...guarded,conditionalSupported:false},'RECONCILE'],
 ['changed request body',{...guarded,samePayload:false},'RECONCILE'],
 ['changed target',{...guarded,sameTarget:false},'RECONCILE'],
 ['412 precondition failure',{...guarded,status:412},'REFRESH'],
 ['428 precondition needed',{status:428},'REFRESH'],
 ['429 does not prove mutation failure',{status:429,retryAt:1100},'RECONCILE'],
 ['429 read waiting',{method:'GET',status:429,retryAt:1100},'WAIT'],
 ['503 read delay passed',{method:'GET',status:503,retryAt:900},'RETRY'],
 ['delay past deadline',{method:'GET',status:429,retryAt:2000},'HOLD'],
 ['missing Retry-After',{method:'GET',status:429},'HOLD'],
 ['dedup expires during delay',{...dedup,status:429,retryAt:1900},'HOLD'],
 ['protected mutation waiting',{...dedup,status:429,retryAt:1400},'WAIT'],
 ['budget exhausted',{...dedup,remaining:0},'HOLD'],
 ['missing time',{...dedup,now:undefined},'HOLD'],
 ['unrecognized method',{method:'UNKNOWN'},'HOLD'],
 ['unknown status',{status:500},'HOLD'],
]
for(const [name,patch,want] of cases) test(name,()=>assert.equal(assess({...base,...patch}).decision,want))
test('cross-product: unprotected mutations never retry',()=>{
 for(const method of ['POST','PATCH','PUT','DELETE']) for(const status of [null,429,503])
  for(const retryAt of [900,1000,1100,2000]) for(const outcome of ['unknown','not-applied'])
   assert.equal(assess({...base,method,status,retryAt,outcome}).decision,'RECONCILE')
})
