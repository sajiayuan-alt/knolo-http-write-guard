import test from 'node:test'
import assert from 'node:assert/strict'
import {digest,describe,decide,parseRetryAfter} from './evidence.mjs'
const original=describe({scopeDigest:digest('synthetic-tenant|synthetic-principal|semantics-v1'),id:'op1',target:'http://localhost/orders',method:'POST',body:'{"qty":1}',key:'sample-key'})
const budget={now:1000,deadline:2000,remaining:1}
const observation={operation:original,at:1000,status:null,outcome:'unknown'}
const contract={operation:original,observedAt:1000,reference:'synthetic documented endpoint contract',kind:'dedup',expiresAt:2500}
const base={original,candidate:original,observation,contract,budget}
const tests=[
 ['exact retry',{},'RETRY'],
 ['wrong operation id',{candidate:{...original,id:'op2'}},'HOLD'],
 ['wrong target',{candidate:{...original,target:'http://localhost/another'}},'HOLD'],
 ['wrong body digest',{candidate:{...original,bodyHash:'a'.repeat(64)}},'HOLD'],
 ['wrong key digest',{candidate:{...original,keyHash:'a'.repeat(64)}},'HOLD'],
 ['wrong method',{candidate:{...original,method:'PUT'}},'HOLD'],
 ['wrong observation id',{observation:{...observation,operation:{...original,id:'op2'}}},'HOLD'],
 ['wrong contract id',{contract:{...contract,operation:{...original,id:'op2'}}},'RECONCILE'],
 ['stale observation',{budget:{...budget,now:32000,deadline:40000}},'HOLD'],
 ['future observation',{observation:{...observation,at:1001}},'HOLD'],
 ['untrusted confirmation',{observation:{...observation,outcome:'confirmed'}},'HOLD'],
 ['contradictory confirmation',{observation:{...observation,outcome:'confirmed',authoritative:true,status:429}},'HOLD'],
 ['valid confirmation',{observation:{...observation,outcome:'confirmed',authoritative:true,status:200}},'DONE'],
 ['untrusted not applied',{observation:{...observation,outcome:'not-applied'}},'HOLD'],
 ['expired contract',{contract:{...contract,expiresAt:1000}},'RECONCILE'],
 ['relative throttle wait',{observation:{...observation,status:429,retryAfter:'0'}},'RETRY'],
 ['deadline kills throttle',{observation:{...observation,status:429,retryAfter:'1'}},'HOLD'],
 ['bad throttle',{observation:{...observation,status:503,retryAfter:'1.5'}},'HOLD'],
 ['stopped budget',{budget:{...budget,remaining:0}},'HOLD']
]
for(const [name,change,want] of tests)test(name,()=>assert.equal(decide({...base,...change}).decision,want))
test('strict Retry-After parsing',()=>{
 const now=Date.UTC(2026,0,1);
 for(const token of ['-1','1.5','1e3','Infinity',' 1','1, 2','2026-01-01','Thu, 32 Jan 2026 00:00:00 GMT','Mon, 01 Jan 2026 00:00:00 GMT','99999999999999999999999999999999']) assert.equal(parseRetryAfter(token,now),null)
 assert.equal(parseRetryAfter('2',now),now+2000)
 assert.equal(parseRetryAfter('Thu, 01 Jan 2026 00:00:01 GMT',now),now+1000)
})

test('relative retry delay is anchored to observed response, not each reevaluation',()=>{
 const e={...base,observation:{...observation,status:429,retryAfter:'1'},budget:{...budget,deadline:3000}}
 assert.equal(decide(e).decision,'WAIT')
 assert.equal(decide({...e,budget:{...e.budget,now:2000}}).decision,'RETRY')
})
test('malformed input holds instead of throwing',()=>{
 for(const x of [null,[],42,'x',{}]) assert.equal(decide(x).decision,'HOLD')
})

test('budget fields cannot overwrite identity or observation outcome',()=>{
 const input={...base,contract:null,budget:{...budget,method:'GET',outcome:'confirmed',status:200}}
 assert.equal(decide(input).decision,'HOLD')
})

test('tenant or other unrecognized operation extensions fail closed',()=>{
 const extra={...original,tenant:'tenant-A'}
 assert.equal(decide({...base,original:extra,candidate:{...extra,tenant:'tenant-B'}}).decision,'HOLD')
 assert.equal(decide({...base,candidate:{...original,customSemanticHeader:'x'}}).decision,'HOLD')
 assert.throws(()=>describe({id:'x',target:'https://example.invalid',method:'POST',scopeDigest:digest('scope'),unexpected:'x'}))
})
test('different declared tenant/principal/semantic scope holds',()=>{
 assert.equal(decide({...base,candidate:{...original,scopeDigest:digest('different-tenant|principal|v2')}}).decision,'HOLD')
 assert.equal(decide({...base,observation:{...observation,operation:{...original,scopeDigest:digest('different-principal')}}}).decision,'HOLD')
 assert.equal(decide({...base,contract:{...contract,operation:{...original,scopeDigest:digest('different-header')}}}).decision,'RECONCILE')
 assert.throws(()=>describe({id:'x',target:'https://example.invalid',method:'POST'}))
})
test('lost original response alone does not confirm an operation',()=>{
 assert.equal(decide({...base,observation:{...observation,outcome:'confirmed',authoritative:true,status:null}}).decision,'HOLD')
})
test('unrecognized semantic fields outside the descriptor fail closed',()=>{
 for(const p of [{tenant:'other'}, {observation:{...observation,tenant:'other'}}, {contract:{...contract,tenant:'other'}}, {budget:{...budget,tenant:'other'}}])
  assert.equal(decide({...base,...p}).decision,'HOLD')
})
