// Wire-level local test: actual HTTP server, actual lost response and duplicate application.
// Binds only to 127.0.0.1; no external API, customer data, or credentials.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer,request} from 'node:http'
import {describe,digest} from './evidence.mjs'
import {guard} from './guard.mjs'
async function fixture(fn) {
 let writes=0, version=1, dropNext=true
 const rows=new Map()
 const server=createServer(async(req,res)=>{
   const chunks=[]; for await(const b of req) chunks.push(b)
   const body=Buffer.concat(chunks).toString()
   if(req.method==='GET'){res.setHeader('content-type','application/json');res.setHeader('etag','"v'+version+'"')
     res.end(JSON.stringify({writes,bodyHash:rows.has(req.headers['x-op'])?digest(rows.get(req.headers['x-op'])):null}));return}
   if(req.method==='PUT' && req.headers['if-match']!=='"v'+version+'"'){res.statusCode=412;res.end();return}
   writes++; version++; rows.set(req.headers['x-op'],body)
   if(dropNext){dropNext=false;res.destroy();return}
   res.statusCode=200;res.end('ok')
 })
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
 const url='http://127.0.0.1:'+server.address().port+'/orders'
 const send=(method,headers={},body='')=>new Promise((resolve,reject)=>{
   const r=request(url,{method,headers,agent:false},res=>{const chunks=[];res.on('data',b=>chunks.push(b));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks).toString(),headers:res.headers}))});
   r.on('error',reject);r.setTimeout(1000,()=>r.destroy(new Error('timeout')));r.end(body)
 })
 try {await fn({url,send,writes:()=>writes})} finally {await new Promise(resolve=>server.close(resolve))}
}
test('actual response loss: naive replay creates two writes; guarded reconciliation creates only one',async()=>{
 await fixture(async({url,send,writes})=>{
   await assert.rejects(send('POST',{'x-op':'A'},'one'))
   assert.equal(writes(),1)
   await send('POST',{'x-op':'A'},'one')
   assert.equal(writes(),2)
 })
 await fixture(async({url,send,writes})=>{
   const original=describe({scopeDigest:digest('synthetic-tenant|synthetic-principal|semantics-v1'),id:'A',target:url,method:'POST',body:'one'})
   await assert.rejects(send('POST',{'x-op':'A'},'one'))
   const now=Date.now(), budget={now,deadline:now+1000,remaining:1}
   const input={original,candidate:original,budget,observation:{operation:original,status:null,outcome:'unknown',at:now}}
   const first=guard(input);assert.equal(first.decision,'RECONCILE');assert.equal(first.knowledgeVerified,true);assert.equal(first.executionAuthorized,false)
   const observed=await send('GET',{'x-op':'A'})
   assert.equal(JSON.parse(observed.body).bodyHash,original.bodyHash)
   const observedAt=Date.now();const reconciled=guard({...input,budget:{now:observedAt,deadline:observedAt+1000,remaining:1},observation:{operation:original,status:observed.status,outcome:'confirmed',authoritative:true,at:observedAt}});assert.equal(reconciled.decision,'DONE');assert.equal(reconciled.knowledgeVerified,true);assert.equal(reconciled.remoteOutcomeVerified,false)
   assert.equal(writes(),1)
 })
})
test('actual conditional write: after lost response and concurrent write the stale If-Match is rejected',async()=>{
 await fixture(async({url,send,writes})=>{
   const head=await send('GET')
   const original=describe({scopeDigest:digest('synthetic-tenant|synthetic-principal|semantics-v1'),id:'A',target:url,method:'PUT',body:'one',tag:head.headers.etag})
   await assert.rejects(send('PUT',{'x-op':'A','if-match':head.headers.etag},'one'))
   const newer=await send('GET')
   assert.equal((await send('PUT',{'x-op':'B','if-match':newer.headers.etag},'two')).status,200)
   const observed=await send('GET')
   const now=Date.now()
   const res=guard({original,candidate:original,observation:{operation:original,status:null,outcome:'unknown',at:now,currentTag:observed.headers.etag},
    contract:{operation:original,observedAt:now,kind:'if-match',reference:'local fixture If-Match'},budget:{now,deadline:now+1000,remaining:1}})
   assert.equal(res.decision,'RECONCILE');assert.equal(res.knowledgeVerified,true);assert.ok(res.rules.some(r=>r.rule==='conditional'))
   assert.equal((await send('PUT',{'x-op':'A','if-match':head.headers.etag},'one')).status,412)
   assert.equal(writes(),2)
 })
})
