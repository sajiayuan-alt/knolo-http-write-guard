/** Real loopback, distinct node processes, synthetic service only.
 * Tests response loss, missing readback before delayed commit, and conflicting identity.
 * This is not a durable distributed exactly-once service. No real business writes.
 */
import assert from 'node:assert/strict'
import {createServer,request} from 'node:http'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {describe,digest} from './evidence.mjs'
import {guard} from './guard.mjs'
import {trustedFixtureAuthority} from './handoff.mjs'
const hash=x=>createHash('sha256').update(x).digest('hex')
const BODY='synthetic repair ticket, not a real customer'
const ID='synthetic-operation'
const scope=digest('fixture-tenant|fixture-principal|scope-v1')
const self=fileURLToPath(import.meta.url)
function call(target,method,id,body=''){
 return new Promise((resolve,reject)=>{
   const q=request(target,{method,agent:false,headers:{'x-op':id}},res=>{
    const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>resolve({status:res.statusCode,record:JSON.parse(Buffer.concat(chunks).toString())}))
   })
   q.on('error',reject);q.setTimeout(3000,()=>q.destroy(Error('timeout')));q.end(body)
 })
}
async function worker(mode,target){
 // All child commands originate in the parent and use only its loopback URL.
 if(!/^http:\/\/127\.0\.0\.1:\d+\/tickets$/.test(target))throw Error('synthetic loopback only')
 if(mode==='initial'){
   try{await call(target,'POST',ID,BODY);process.exitCode=90}
   catch{process.exitCode=91} // intentionally end this process; in-memory state is lost.
 }else if(mode==='repeat'){console.log(JSON.stringify(await call(target,'POST',ID,BODY)))}
 else if(mode==='recover'||mode==='mismatch'){
   const original=describe({id:ID,target,method:'POST',body:mode==='mismatch'?BODY+' different intent':BODY,scopeDigest:scope})
   const reply=await call(target,'GET',ID)
   const authority=trustedFixtureAuthority(),now=Date.now()
   const h=authority.start(original,'recovery-fixture',now)
   const observation=authority.observe(original,reply,now)
   const accepted=authority.consume({original,candidate:original,recipient:'recovery-fixture',now,handoff:h,evidence:observation})
   assert(accepted.ok)
   const decision=guard({original,candidate:original,observation:accepted.observation,budget:{now,deadline:now+60000,remaining:1}})
   assert.equal(decision.knowledgeVerified,true)
   assert.equal(decision.executionAuthorized,false)
   console.log(JSON.stringify({readStatus:reply.status,decision:decision.decision,reason:decision.reason,knowledgeVerified:decision.knowledgeVerified,executionAuthorized:decision.executionAuthorized,remoteOutcomeVerified:decision.remoteOutcomeVerified}))
 }else throw Error('unknown synthetic mode')
}
function child(mode,target,expectedCode=0){
 return new Promise((resolve,reject)=>{
   const c=spawn(process.execPath,[self,'--worker',mode,target],{stdio:['ignore','pipe','pipe'],env:{PATH:process.env.PATH??''}})
   const chunks=[],errors=[]
   const timeout=setTimeout(()=>{c.kill();reject(Error('child timeout'))},35000)
   c.stdout.on('data',b=>chunks.push(b));c.stderr.on('data',b=>errors.push(b))
   c.on('error',e=>{clearTimeout(timeout);reject(e)})
   c.on('close',(code)=>{clearTimeout(timeout);try{
    assert.equal(code,expectedCode,Buffer.concat(errors).toString())
    const out=Buffer.concat(chunks).toString().trim()
    resolve({pid:c.pid,exit:code,result:out?JSON.parse(out):null})
   }catch(e){reject(e)}})
 })
}
async function fixture(delayFirst,run){
 let count=0,requests=0,first=true,pending=null;const rows=new Map()
 function commit(op,body){count++;const row={opId:op,bodyHash:hash(body),ticket:'synthetic-'+count};rows.set(op,row);return row}
 const server=createServer(async(req,res)=>{
   const chunks=[];for await(const b of req)chunks.push(b)
   const op=req.headers['x-op'],body=Buffer.concat(chunks).toString()
   if(req.method==='GET'){const row=rows.get(op);res.statusCode=row?200:404;res.end(JSON.stringify(row??{}));return}
   requests++
   if(first){
    first=false
    if(delayFirst)pending={op,body};else commit(op,body)
    res.destroy();return
   }
   res.statusCode=201;res.end(JSON.stringify(commit(op,body)))
 })
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
 const target='http://127.0.0.1:'+server.address().port+'/tickets'
 try{return await run({target,count:()=>count,requests:()=>requests,release:()=>{assert(pending);commit(pending.op,pending.body);pending=null}})}
 finally{await new Promise(resolve=>server.close(resolve))}
}
async function main(){
 const naive=await fixture(false,async f=>{
   const a=await child('initial',f.target,91);const b=await child('repeat',f.target)
   assert.notEqual(a.pid,b.pid);assert.equal(f.count(),2)
   return {separateProcesses:true,firstProcessEndedAfterLostResponse:a.exit===91,writeRequests:f.requests(),committedTickets:f.count()}
 })
 const verified=await fixture(false,async f=>{
   const a=await child('initial',f.target,91);const b=await child('recover',f.target);const c=await child('mismatch',f.target)
   assert.notEqual(a.pid,b.pid);assert.equal(b.result.decision,'DONE');assert.equal(c.result.decision,'HOLD')
   assert.equal(f.requests(),1);assert.equal(f.count(),1)
   return {separateProcesses:true,firstProcessEndedAfterLostResponse:a.exit===91,recovery:b.result,changedPayload:c.result,writeRequests:f.requests(),committedTickets:f.count()}
 })
 // Resolve the delayed commit deterministically (no sleep-based timing).
 const delayed=await fixture(true,async f=>{
   const a=await child('initial',f.target,91);assert.equal(f.count(),0)
   const b=await child('recover',f.target);assert.notEqual(a.pid,b.pid)
   assert.equal(b.result.readStatus,404);assert.equal(b.result.decision,'HOLD');assert.equal(f.count(),0)
   f.release()
   const c=await child('recover',f.target)
   assert.equal(c.result.readStatus,200);assert.equal(c.result.decision,'DONE')
   assert.equal(f.requests(),1);assert.equal(f.count(),1)
   return {firstReadBeforeCommit:b.result,secondReadAfterCommit:c.result,committedTickets:f.count(),writeRequests:f.requests(),distinctRecoveryProcesses:b.pid!==c.pid}
 })
 console.log(JSON.stringify({schema:'synthetic-process-recovery-v1',naive,verified,delayed,limits:'Actual separate child processes and loopback HTTP. Fixture survives child exit; not durable server crash recovery, not distributed exactly-once. Trusted fixture knows the operation and is not production authentication. No execution authorization.'},null,2))
}
if(process.argv[2]==='--worker')await worker(process.argv[3],process.argv[4])
else await main()
