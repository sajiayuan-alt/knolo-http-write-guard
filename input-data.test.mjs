import test from 'node:test'
import assert from 'node:assert/strict'
import {digest,describe,decide} from './evidence.mjs'
import {guard} from './guard.mjs'
const op=describe({id:'probe',target:'https://example.invalid/x',method:'POST',key:'fixture',scopeDigest:digest('synthetic')})
const valid={original:op,candidate:op,observation:{operation:op,at:1000,status:null,outcome:'unknown'},contract:{operation:op,observedAt:1000,reference:'fixture',kind:'dedup',expiresAt:5000},budget:{now:1000,deadline:2000,remaining:1}}
test('data snapshot preserves a valid repeated reference; JSON fixture remains a decision',()=>assert.equal(decide(valid).decision,'RETRY'))
test('proxy and revoked proxy are held without any trap invocation',()=>{
 let n=0
 const trap=new Proxy(valid,{get(){n++;return undefined},ownKeys(){n++;return []},getPrototypeOf(){n++;return null}})
 const revoked=Proxy.revocable({},{});revoked.revoke()
 for(const x of [trap,revoked.proxy,{...valid,candidate:trap},{...valid,observation:revoked.proxy}])assert.equal(decide(x).decision,'HOLD')
 assert.equal(n,0)
})
test('accessor does not run at top level, or under operation/observation/contract/budget',()=>{
 let n=0
 for(const path of ['candidate','operation','outcome','kind','remaining']){
  const o=path==='candidate'?{...valid}:path==='operation'?{...op}:path==='outcome'?{...valid.observation}:path==='kind'?{...valid.contract}:{...valid.budget}
  const name=path==='operation'?'scopeDigest':path
  Object.defineProperty(o,name,{enumerable:true,get(){n++;return path==='candidate'?op:true}})
  const v=path==='candidate'?o:path==='operation'?{...valid,candidate:o}:path==='outcome'?{...valid,observation:o}:path==='kind'?{...valid,contract:o}:{...valid,budget:o}
  assert.equal(decide(v).decision,'HOLD')
 }
 assert.equal(n,0)
})
test('guard rejects getter before choosing rule receipts',()=>{
 let n=0;const o={...valid}
 Object.defineProperty(o,'original',{enumerable:true,get(){n++;return op}})
 const result=guard(o)
 assert.equal(result.decision,'HOLD');assert.equal(result.knowledgeVerified,false);assert.equal(result.executionAuthorized,false);assert.equal(n,0)
})
test('descriptor raw accessor and revoked proxy do not execute',()=>{
 let n=0;const o={id:'x',target:'https://example.invalid',method:'POST',scopeDigest:digest('fixture')}
 Object.defineProperty(o,'body',{enumerable:true,get(){n++;return 'x'}})
 assert.throws(()=>describe(o));assert.equal(n,0)
 const {proxy,revoke}=Proxy.revocable({},{});revoke();assert.throws(()=>describe(proxy))
})
test('cyclic, exotic, hidden or symbol fields and excessively deep data fail closed',()=>{
 const cyc={};cyc.loop=cyc
 const hidden={...op};Object.defineProperty(hidden,'tag',{enumerable:false,value:null})
 const symbol={...op,[Symbol('scope')]:1}
 const deep={};let p=deep;for(let i=0;i<12;i++)p=p.child={}
 for(const candidate of [cyc,hidden,symbol,deep,new Date(),new Map(),new Set(),new WeakRef({}),new FinalizationRegistry(()=>{})])assert.equal(decide({...valid,candidate}).decision,'HOLD')
})
test('operation-specific observations and contracts require exact inclusive freshness boundary',()=>{
 const budget={now:31000,deadline:35000,remaining:1}
 const contract={...valid.contract,observedAt:1000,expiresAt:40000}
 const observation={...valid.observation,at:1000}
 assert.equal(decide({...valid,budget,contract,observation}).decision,'RETRY')
 assert.equal(decide({...valid,budget:{...budget,now:31001},contract,observation}).decision,'HOLD')
 assert.equal(decide({...valid,budget,contract:{...contract,observedAt:999},observation}).decision,'RECONCILE')
})
test('describe rejects nested body and key Proxy, revoked Proxy or object getter before crypto access',()=>{
 let n=0
 const traps={get(){n++;throw Error('unexpected get')},getPrototypeOf(){n++;throw Error('unexpected prototype')},ownKeys(){n++;throw Error('unexpected keys')},getOwnPropertyDescriptor(){n++;throw Error('unexpected descriptor')}}
 const revoked=Proxy.revocable(Buffer.from('fixture'),{});revoked.revoke()
 const object=Object.defineProperty({},'constructor',{get(){n++;throw Error('unexpected constructor')}})
 const choices=[new Proxy(Buffer.from('fixture'),traps),new Proxy(new Uint8Array([1]),traps),new Proxy(new String('fixture'),traps),revoked.proxy,object]
 const descriptor={id:'x',target:'https://example.invalid',method:'POST',scopeDigest:digest('scope')}
 for(const value of choices){
   for(const field of ['body','key'])assert.throws(()=>describe({...descriptor,[field]:value}),TypeError)
   assert.throws(()=>digest(value),TypeError)
 }
 assert.equal(n,0)
})
test('public descriptor preserves supported text encoding; raw binary and coercions are rejected',()=>{
 const input={id:'x',target:'https://example.invalid',method:'POST',scopeDigest:digest('scope')}
 assert.equal(describe({...input,body:'你好',key:'sample'}).bodyHash,digest('你好'))
 assert.equal(describe(input).bodyHash,digest(''))
 assert.equal(describe(input).keyHash,null)
 const bad=[undefined,null,12,{},new String('text'),Buffer.from('text'),new Uint8Array([1,2])]
 for(const v of bad)assert.throws(()=>digest(v),TypeError)
 for(const v of bad.filter(v=>v!==undefined)){
   assert.throws(()=>describe({...input,body:v}),TypeError)
   if(v!==null)assert.throws(()=>describe({...input,key:v}),TypeError)
 }
})
