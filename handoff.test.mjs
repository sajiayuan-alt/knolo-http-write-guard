import test from 'node:test'
import assert from 'node:assert/strict'
import {describe,digest,decide} from './evidence.mjs'
import {trustedFixtureAuthority} from './handoff.mjs'
const now=1000
const op=describe({id:'synthetic-handoff',target:'https://example.invalid/tickets',method:'POST',scopeDigest:digest('synthetic-scope'),body:'fixture'})
const recipient='fixture-reader'
const confirmed={status:200,record:{opId:op.id,bodyHash:op.bodyHash,ticket:'synthetic-t1'}}
const unknown={status:404,record:{}}
function fixture(reply=unknown){
 const authority=trustedFixtureAuthority()
 const handoff=authority.start(op,recipient,now), evidence=authority.observe(op,reply,now)
 return {authority,input:{original:op,candidate:op,recipient,now,handoff,evidence}}
}
test('signed 404 cannot turn into an authoritative 200 through a changing envelope getter; zero reads',()=>{
 const {authority,input}=fixture()
 const originalPayload=input.evidence.payload
 const forged={...originalPayload,status:200,outcome:'confirmed',bodyHash:op.bodyHash,opId:op.id}
 let calls=0; const dynamic={mac:input.evidence.mac}
 Object.defineProperty(dynamic,'payload',{enumerable:true,get(){calls++;return calls<=2?originalPayload:forged}})
 assert.equal(authority.consume({...input,evidence:dynamic}).decision,'HOLD')
 assert.equal(calls,0)
 const real=authority.consume(input)
 assert.equal(real.ok,true);assert.equal(real.observation.status,404);assert.equal(real.observation.authoritative,false)
 assert.equal(decide({original:op,candidate:op,observation:real.observation,budget:{now,deadline:2000,remaining:1}}).decision,'HOLD')
})
test('both envelope fields, deep payload fields and original/candidate getters are refused without evaluation',()=>{
 let reads=0
 for(const location of ['handoff','evidence','original','candidate']){
  const {authority,input}=fixture()
  const o={...input[location]}
  const key=['handoff','evidence'].includes(location)?'mac':'id'
  Object.defineProperty(o,key,{enumerable:true,get(){reads++;return input[location][key]}})
  assert.equal(authority.consume({...input,[location]:o}).decision,'HOLD')
  assert.equal(authority.consume(input).ok,true,'invalid probe must not consume nonce')
 }
 for(const location of ['handoff','evidence']){
  const {authority,input}=fixture()
  const payload={...input[location].payload}
  Object.defineProperty(payload,'operation',{enumerable:true,get(){reads++;return input[location].payload.operation}})
  assert.equal(authority.consume({...input,[location]:{...input[location],payload}}).decision,'HOLD')
 }
 assert.equal(reads,0)
})
test('proxy and revoked proxy at input/envelope/payload boundaries stop before any traps',()=>{
 let calls=0
 const traps={get(){calls++;return undefined},ownKeys(){calls++;return []},getPrototypeOf(){calls++;return null},getOwnPropertyDescriptor(){calls++;return undefined}}
 const {authority,input}=fixture()
 const revoked=Proxy.revocable({},{});revoked.revoke()
 for(const v of [new Proxy(input,traps),{...input,handoff:new Proxy(input.handoff,traps)},{...input,evidence:{...input.evidence,payload:new Proxy(input.evidence.payload,traps)}},revoked.proxy,{...input,candidate:revoked.proxy}])
   assert.equal(authority.consume(v).decision,'HOLD')
 assert.equal(calls,0);assert.equal(authority.consume(input).ok,true)
})
test('start and observe validate snapshot before use; revoked, accessors, unknown fields and invalid clocks do not issue valid records',()=>{
 let calls=0;const authority=trustedFixtureAuthority(),bad={...op}
 Object.defineProperty(bad,'id',{enumerable:true,get(){calls++;return op.id}})
 const revoked=Proxy.revocable({},{});revoked.revoke()
 const reply={...confirmed}
 Object.defineProperty(reply,'record',{enumerable:true,get(){calls++;return confirmed.record}})
 assert.throws(()=>authority.start(bad,recipient,now),TypeError)
 assert.throws(()=>authority.observe(bad,confirmed,now),TypeError)
 assert.throws(()=>authority.observe(op,reply,now),TypeError)
 const record={...confirmed.record}
 Object.defineProperty(record,'bodyHash',{enumerable:true,get(){calls++;return op.bodyHash}})
 assert.throws(()=>authority.observe(op,{status:200,record},now),TypeError)
 assert.throws(()=>authority.observe(op,revoked.proxy,now),TypeError)
 assert.equal(calls,0)
 for(const args of [[op,'',now],[op,recipient,-1],[op,recipient,now,0],[op,recipient,now,30001],[op,recipient,Number.MAX_SAFE_INTEGER,1],[{...op,tenant:'other'},recipient,now]])
  assert.throws(()=>authority.start(...args),TypeError)
 for(const r of [{status:'200',record:{}},{status:200,record:{evil:true}},{status:200,record:{bodyHash:'bad'}},{status:200,record:[]},{status:404,record:{},extra:1}])
  assert.throws(()=>authority.observe(op,r,now),TypeError)
})
test('valid confirmed readback succeeds once; modified signed envelope or expired evidence does not',()=>{
 const {authority,input}=fixture(confirmed)
 const forged={...input.evidence,payload:{...input.evidence.payload,bodyHash:'a'.repeat(64)}}
 assert.equal(authority.consume({...input,evidence:forged}).decision,'HOLD')
 assert.equal(authority.consume({...input,now:now+30000}).decision,'HOLD')
 assert.equal(authority.consume({...input,now:now-1}).decision,'HOLD')
 const result=authority.consume(input)
 assert.equal(result.ok,true)
 assert.equal(decide({original:op,candidate:op,observation:result.observation,budget:{now,deadline:2000,remaining:1}}).decision,'DONE')
 assert.equal(authority.consume(input).decision,'HOLD')
})
