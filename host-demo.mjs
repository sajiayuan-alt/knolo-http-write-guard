/** Actual official MCP SDK host, using synthetic loopback ticket service.
 * Uses a fixture trust authority and read-only Knolo; no real ticket/payment API.
 */
import assert from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/client'
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {mkdtempSync,mkdirSync,copyFileSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {createServer,request} from 'node:http'
import {digest,describe} from './evidence.mjs'
import {guard} from './guard.mjs'
import {trustedFixtureAuthority} from './handoff.mjs'
const here=dirname(fileURLToPath(import.meta.url))
const tmp=mkdtempSync(join(tmpdir(),'ticket-guard-demo-'))
const source=join(here,'proof')
const pin=JSON.parse(readFileSync(join(source,'pin.json')))
const image=join(tmp,'skills.v5'),policy=join(tmp,'policy.json')
copyFileSync(join(source,'skills.v5'),image);copyFileSync(join(source,'policy.json'),policy)
const env={PATH:process.env.PATH??'',HOME:tmp,XDG_CONFIG_HOME:join(tmp,'config')}
const cli=join(here,'node_modules/@knolo/cli/bin/knolo.mjs')
const serverBin=join(here,'node_modules/@knolo/mcp/bin/knolo-mcp.mjs')
function run(args){const r=spawnSync(process.execPath,[cli,...args],{env,encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout}
const retrieved=[]
const sdkProof=join(source,'local-sdk-handoff');mkdirSync(sdkProof,{recursive:true})
async function retrieve(agent,queries){
 const dir=join(tmp,agent);mkdirSync(dir);const audit=join(dir,'audit');mkdirSync(audit)
 const config=join(dir,'mount.json')
 run(['mount','add','sha256:'+pin.sha256,'--path',image,'--policy',policy,'--config',config,'--id','skills','--agent',agent,'--audit-dir',audit])
 const client=new Client({name:agent,version:'1.0.0'})
 const transport=new StdioClientTransport({command:process.execPath,args:[serverBin,'--config',config],env})
 try{
  await client.connect(transport)
  const tools=await client.listTools()
  for(const name of ['knolo_search','knolo_get','knolo_verify','knolo_status'])assert(tools.tools.some(t=>t.name===name))
  assert(tools.tools.every(t=>!/(write|delete|update|retry)/i.test(t.name)), 'unexpected mutation tool')
  for(const [label,query,heading] of queries){
   const result=await client.callTool({name:'knolo_search',arguments:{query,imageIds:['skills']}})
   assert.notEqual(result.isError,true)
   const data=result.structuredContent,hit=data.hits[0]
   assert.equal(hit.stateRoot,pin.stateRoot)
   const got=await client.callTool({name:'knolo_get',arguments:{imageId:hit.imageId,objectId:hit.objectId,stateRoot:hit.stateRoot}})
   assert.notEqual(got.isError,true);assert(got.structuredContent.content.includes(heading))
   const id=data.receipts[0].receiptId, file=join(tmp,label+'.receipt.json')
   run(['receipt','export',id,'--config',config,'--out',file,'--redact'])
   copyFileSync(file,join(sdkProof,label+'.receipt.json'))
   const verification=JSON.parse(run(['receipt','verify',file,'--pack',image]))
   const citation=JSON.parse(run(['receipt','cite',file,'--pack',image]))
   assert.equal(verification.ok,true);assert.equal(verification.redactedCaller,true)
   assert.equal(citation.version,'knolo-verified-answer-v1')
   writeFileSync(join(sdkProof,label+'.verify.json'),JSON.stringify(verification,null,2)+'\n')
   writeFileSync(join(sdkProof,label+'.cite.json'),JSON.stringify(citation,null,2)+'\n')
   retrieved.push({agent,label,object:hit.objectId,receiptId:id})
  }
 }finally{await client.close()}
}
async function tickets(fn){
 let count=0, drop=true;const rows=new Map()
 const s=createServer(async(req,res)=>{
  const b=[];for await(const v of req)b.push(v)
  const body=Buffer.concat(b).toString(),opId=req.headers['x-op'];
  if(req.method==='GET'){
   const row=rows.get(opId);res.statusCode=row?200:404;res.setHeader('content-type','application/json');res.end(JSON.stringify(row??{}));return
  }
  count++; rows.set(opId,{opId,bodyHash:digest(body),ticket:'T-'+count})
  if(drop){drop=false;res.destroy();return}
  res.statusCode=201;res.end(JSON.stringify(rows.get(opId)))
 })
 await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve)})
 const target='http://127.0.0.1:'+s.address().port+'/tickets'
 const call=(method,opId,body='')=>new Promise((resolve,reject)=>{
  const r=request(target,{method,agent:false,headers:{'x-op':opId}},res=>{
   const b=[];res.on('data',v=>b.push(v));res.on('end',()=>resolve({status:res.statusCode,record:JSON.parse(Buffer.concat(b).toString())}))
  });r.on('error',reject);r.setTimeout(2500,()=>r.destroy(Error('timeout')));r.end(body)
 })
 try{return await fn({target,call,count:()=>count})}finally{await new Promise(resolve=>s.close(resolve))}
}
try{
 await retrieve('sender-agent',[['ambiguity','deduplication contract original key','Duplicate-write guard']])
 await retrieve('receiver-agent',[['handoff','decision vocabulary receipt handoff','Handoff record']])
 const body='synthetic laptop repair request'
 const naive=await tickets(async({call,count})=>{
  await assert.rejects(call('POST','ticket-op-a',body))
  await call('POST','ticket-op-a',body)
  assert.equal(count(),2);return count()
 })
 const guarded=await tickets(async({target,call,count})=>{
  const original=describe({scopeDigest:digest('synthetic-tenant|synthetic-principal|semantics-v1'),id:'ticket-op-a',target,method:'POST',body})
  const alternative=describe({scopeDigest:digest('synthetic-tenant|synthetic-principal|semantics-v1'),id:'ticket-op-b',target,method:'POST',body:'different ticket'})
  await assert.rejects(call('POST',original.id,body))
  const authority=trustedFixtureAuthority(),now=Date.now()
  const h=authority.start(original,'receiver-agent',now)
  // Agent B must not mutate to resolve uncertainty; the read is performed by the
  // fixture's trusted observer, and the service status matches the exact body.
  const observed=await call('GET',original.id)
  const e=authority.observe(original,observed,now)
  const unrelated=authority.observe(alternative,observed,now)
  const foreign=trustedFixtureAuthority().observe(original,observed,now)
  const base={original,candidate:original,recipient:'receiver-agent',now,handoff:h,evidence:e}
  const fake={payload:{...e.payload,outcome:'confirmed',opId:'forged'},mac:e.mac}
  assert.equal(authority.consume({...base,recipient:'wrong-agent'}).decision,'HOLD')
  assert.equal(authority.consume({...base,evidence:fake}).decision,'HOLD')
  assert.equal(authority.consume({...base,evidence:foreign}).decision,'HOLD')
  assert.equal(authority.consume({...base,evidence:unrelated}).decision,'HOLD')
  assert.equal(authority.consume({...base,candidate:alternative}).decision,'HOLD')
  assert.equal(authority.consume({...base,candidate:{...original,scopeDigest:digest('other-synthetic-tenant')}}).decision,'HOLD')
  const expired=authority.start(original,'receiver-agent',now,1)
  assert.equal(authority.consume({...base,handoff:expired,now:now+2}).decision,'HOLD')
  // Simulate two receivers racing for the same local handoff in the same process.
  const competing=await Promise.all([0,1].map(()=>Promise.resolve().then(()=>authority.consume(base))))
  assert.equal(competing.filter(x=>x.ok).length,1)
  assert.equal(competing.filter(x=>x.decision==='HOLD').length,1)
  const accepted=competing.find(x=>x.ok)
  const decision=guard({original,candidate:original,observation:accepted.observation,
    budget:{now,deadline:now+60000,remaining:1}},tmp)
  assert.equal(decision.decision,'DONE');assert.equal(decision.knowledgeVerified,true)
  assert.equal(decision.executionAuthorized,false);assert.equal(decision.remoteOutcomeVerified,false)
  assert.equal(authority.consume(base).decision,'HOLD')
  assert.equal(count(),1)
  // Correctly verify-and-cite each rule from a distinct SDK client. A valid but
  // wrong-topic receipt copied into the ambiguity slot cannot substitute it.
  copyFileSync(join(tmp,'handoff.receipt.json'),join(tmp,'ambiguity.receipt.json'))
  const bad=guard({original,candidate:original,observation:accepted.observation,
    budget:{now,deadline:now+60000,remaining:1}},tmp)
  assert.equal(bad.decision,'HOLD');assert.equal(bad.knowledgeVerified,false)
  return {writes:count(),decision:decision.decision,knowledgeVerified:true,
    receiverMutationAuthorized:false,wrongRecipientRejected:true,forgedObservationRejected:true,foreignAuthorityRejected:true,
    crossOperationRejected:true,candidateSwapRejected:true,scopeSwapRejected:true,expiredHandoffRejected:true,
    singleConsumerRace:true,duplicateHandoffRejected:true,wrongValidReceiptRejected:true,
    ruleReferences:decision.rules.map(r=>({rule:r.rule,objectId:r.objectId,receiptId:r.receiptId,bundleSha256:r.bundleSha256}))}
 })
 const summary={sdk:'@modelcontextprotocol/client@2.6.0',separateMcpClients:2,
  readOnlyKnolo:true,liveRules:retrieved,naiveTicketWrites:naive,guarded,
  limitation:'Synthetic loopback, ephemeral shared local authority; no distributed or production exactly-once guarantee.'}
 writeFileSync(join(sdkProof,'comparison.json'),JSON.stringify(summary,null,2)+'\n')
 console.log(JSON.stringify(summary,null,2))
}finally{rmSync(tmp,{recursive:true,force:true})}
