/**
 * Original fictional used-parts business fixture: actual loopback HTTP service.
 * No real customer, serial number, inventory, pricing or payment.
 * Run: node parts-reservation.mjs ../v6-handoff-fix
 * The guard supplies evidence-bound decisions; ordinary valid writes are
 * issued by this fixture's synthetic order workflow, never by the guard.
 */
import assert from 'node:assert/strict';
import {createServer, request} from 'node:http';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const dir=resolve(process.argv[2]??'.');
const {describe,digest}=await import(pathToFileURL(resolve(dir,'evidence.mjs')));
const {guard}=await import(pathToFileURL(resolve(dir,'guard.mjs')));
const {trustedFixtureAuthority}=await import(pathToFileURL(resolve(dir,'handoff.mjs')));
const scope=digest('fictional dismantler|counter-assistant|reserve-v1');
const bodyA=JSON.stringify({order:'DEMO-101',line:'1',sku:'SAMPLE-DOOR-MODULE',units:1});
const bodyB=JSON.stringify({order:'DEMO-102',line:'1',sku:'SAMPLE-DOOR-MODULE',units:1});
const idA='reservation-DEMO-101-1', idB='reservation-DEMO-102-1';
function call(target,method,id,body=''){
 return new Promise((ok,fail)=>{
  const q=request(target,{method,agent:false,headers:{'x-op':id}},res=>{
   const chunks=[];res.on('data',x=>chunks.push(x));
   res.on('end',()=>{try{ok({status:res.statusCode,record:JSON.parse(Buffer.concat(chunks).toString())});}catch(e){fail(e)}});
  });
  q.on('error',fail);q.setTimeout(3000,()=>q.destroy(Error('timeout')));q.end(body);
 });
}
async function experiment(mode){
 // Accepted inspection state, not supplied by buyer request. C is quarantined.
 const inventory=[{unit:'SAMPLE-A',inspection:'pass',order:null},{unit:'SAMPLE-B',inspection:'pass',order:null},{unit:'SAMPLE-C',inspection:'quarantine',order:null}];
 const ledger=[];let postRequests=0,firstA=true,pending;
 function snapshot(){
  const counters={physical:inventory.length,quarantine:inventory.filter(x=>x.inspection==='quarantine').length,available:inventory.filter(x=>x.inspection==='pass'&&!x.order).length,reserved:inventory.filter(x=>x.inspection==='pass'&&x.order).length};
  assert.equal(counters.physical,counters.quarantine+counters.available+counters.reserved);
  return counters;
 }
 function reserve(id,body){
  const intent=JSON.parse(body);
  const unit=inventory.find(x=>x.inspection==='pass'&&!x.order);
  if(!unit)return {status:409,record:{reason:'No inspected unreserved unit'}};
  unit.order=intent.order;
  const row={opId:id,bodyHash:digest(body),ticket:unit.unit,order:intent.order};
  ledger.push(row);
  return {status:201,record:{opId:row.opId,bodyHash:row.bodyHash,ticket:row.ticket}};
 }
 const server=createServer(async(req,res)=>{
  const chunks=[];for await(const b of req)chunks.push(b);
  const id=req.headers['x-op'],body=Buffer.concat(chunks).toString();
  if(req.method==='GET'){
   const x=ledger.find(r=>r.opId===id);
   res.statusCode=x?200:404;res.end(JSON.stringify(x?{opId:x.opId,bodyHash:x.bodyHash,ticket:x.ticket}:{}));return;
  }
  if(req.method!=='POST'){res.statusCode=405;res.end('{}');return}
  postRequests++;
  // Model a legacy non-idempotent reservation endpoint losing its first response.
  if(id===idA&&firstA){firstA=false;if(mode==='delayed')pending={id,body};else reserve(id,body);res.destroy();return}
  const x=reserve(id,body);res.statusCode=x.status;res.end(JSON.stringify(x.record));
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 const target='http://127.0.0.1:'+server.address().port+'/reservations';
 const original=describe({id:idA,target,method:'POST',body:bodyA,scopeDigest:scope});
 const initial=snapshot();
 let lostResponse=false;
 const evidence=[];
 async function observe(){
  const reply=await call(target,'GET',idA);
  const now=Date.now(),authority=trustedFixtureAuthority();
  const h=authority.start(original,'fixture-assistant',now);
  const e=authority.observe(original,reply,now);
  const received=authority.consume({original,candidate:original,recipient:'fixture-assistant',now,handoff:h,evidence:e});
  assert(received.ok);
  const result=guard({original,candidate:original,observation:received.observation,budget:{now,deadline:now+60000,remaining:1}});
  assert.equal(result.knowledgeVerified,true);
  assert.equal(result.executionAuthorized,false);
  assert.equal(result.remoteOutcomeVerified,false);
  evidence.push({readStatus:reply.status,decision:result.decision,rules:result.rules.map(x=>({rule:x.rule,receiptId:x.receiptId})),knowledgeVerified:true,executionAuthorized:false,remoteOutcomeVerified:false});
  return result.decision;
 }
 try{
  try{await call(target,'POST',idA,bodyA);assert.fail('expected dropped response')}catch(e){if(e.code!=='ECONNRESET')throw e;lostResponse=true}
  const afterLost=snapshot();
  if(mode==='blind'){
   const repeat=await call(target,'POST',idA,bodyA);assert.equal(repeat.status,201);
  }else if(mode==='delayed'){
   assert.equal(await observe(),'HOLD');
   assert.equal(snapshot().reserved,0);
   assert(pending);
   const result=reserve(pending.id,pending.body);pending=null;assert.equal(result.status,201);
   assert.equal(await observe(),'DONE');
  }else{
   assert.equal(await observe(),'DONE');
  }
  const afterRecovery=snapshot();
  // A genuinely DIFFERENT authorized fixture order is not suppressed: it
  // proves why duplicate handling should distinguish intent, not just SKU.
  const legitimateB=await call(target,'POST',idB,bodyB);
  const final=snapshot();
  const counts={orderA:ledger.filter(x=>x.order==='DEMO-101').length,orderB:ledger.filter(x=>x.order==='DEMO-102').length};
  assert.equal(final.physical,3);assert.equal(final.quarantine,1);
  assert.equal(inventory.find(x=>x.inspection==='quarantine').order,null);
  if(mode==='blind'){assert.equal(counts.orderA,2);assert.equal(counts.orderB,0);assert.equal(legitimateB.status,409);assert.equal(postRequests,3)}
  else{assert.equal(counts.orderA,1);assert.equal(counts.orderB,1);assert.equal(legitimateB.status,201);assert.equal(postRequests,2)}
  return {lostResponse,initial,afterLost,afterRecovery,final,counts,postRequests,legitimateOrderBStatus:legitimateB.status,evidence,ledger:ledger.map(({opId,ticket,order})=>({opId,ticket,order}))};
 }finally{await new Promise(ok=>server.close(ok))}
}
const blind=await experiment('blind'),verified=await experiment('verified'),delayed=await experiment('delayed');
console.log(JSON.stringify({schema:'synthetic-parts-reservation-demo-v1',fixture:'3 fictional door modules, 2 passed inspection, 1 quarantined; reservation is not shipment, sale, payment or physical inventory removal',blind,verified,delayed,limits:'Real local HTTP with trusted in-process mock observer and synthetic inventory. Receipt proves pinned rule retrieval only; no remote outcome authentication, mutation authorization, distributed transaction, production deployment or actual stock management.'},null,2));
