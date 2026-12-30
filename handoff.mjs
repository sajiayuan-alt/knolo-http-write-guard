/** Local demonstration of authenticated observations and one-time handoff consumption.
 * No persistent store, distributed transaction, network write, or production trust.
 * Verify and consume one plain-data snapshot, never a live envelope or getter.
 */
import {createHmac,randomBytes,timingSafeEqual,createHash} from 'node:crypto'
import {snapshotInput} from './input-data.mjs'
const hash=b=>createHash('sha256').update(b).digest('hex')
const canonical=x=>{
 if(x===null||typeof x!=='object')return JSON.stringify(x)
 return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}'
}
const fingerprint=o=>hash(canonical(o))
const isRecord=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const exact=(x,keys)=>isRecord(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))
const allowed=(x,keys)=>isRecord(x)&&Object.keys(x).every(k=>keys.includes(k))
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const text=(x,max=8192)=>typeof x==='string'&&x.length>0&&x.length<=max
const time=x=>Number.isSafeInteger(x)&&x>=0
const status=x=>Number.isInteger(x)&&x>=100&&x<=599
const methods=new Set(['GET','HEAD','OPTIONS','POST','PATCH','PUT','DELETE'])
const opKeys=['id','target','method','bodyHash','keyHash','tag','scopeDigest']
const validOp=x=>exact(x,opKeys)&&text(x.id)&&text(x.target)&&methods.has(x.method)&&hex(x.bodyHash)&&
 (x.keyHash===null||hex(x.keyHash))&&(x.tag===null||text(x.tag))&&hex(x.scopeDigest)
const validHandoff=x=>exact(x,['kind','nonce','operation','recipient','issuedAt','expiresAt'])&&x.kind==='handoff'&&
 typeof x.nonce==='string'&&/^local-handoff-[1-9]\d*$/.test(x.nonce)&&hex(x.operation)&&text(x.recipient,128)&&
 time(x.issuedAt)&&time(x.expiresAt)&&x.expiresAt>x.issuedAt&&x.expiresAt-x.issuedAt<=30000
const validObservation=x=>exact(x,['kind','operation','status','outcome','bodyHash','opId','observedAt'])&&x.kind==='observation'&&
 hex(x.operation)&&status(x.status)&&['unknown','confirmed','conflict'].includes(x.outcome)&&
 (x.bodyHash===null||hex(x.bodyHash))&&(x.opId===null||text(x.opId))&&time(x.observedAt)
const validEnvelope=(x,valid)=>exact(x,['payload','mac'])&&hex(x.mac)&&valid(x.payload)
function observationConsistent(e,original){
 const matches=e.opId===original.id&&e.bodyHash===original.bodyHash
 const expected=e.status===200&&matches?'confirmed':e.status===404?'unknown':'conflict'
 return e.outcome===expected
}
export function trustedFixtureAuthority(){
 const key=randomBytes(32),seen=new Set()
 let counter=0
 const macFor=payload=>createHmac('sha256',key).update(canonical(payload)).digest('hex')
 function seal(payload) {
  // This payload is constructed internally from already validated snapshots.
  const clean=snapshotInput(payload)
  return {payload:clean,mac:macFor(clean)}
 }
 function verified(envelope){
  // Caller has validated the single, detached snapshot including the schema.
  return timingSafeEqual(Buffer.from(envelope.mac,'hex'),Buffer.from(macFor(envelope.payload),'hex'))
 }
 function start(original,recipient,now,ttl=30000){
  const op=snapshotInput(original)
  if(!validOp(op)||!text(recipient,128)||!time(now)||!time(ttl)||ttl<=0||ttl>30000||
     !time(now+ttl)||!Number.isSafeInteger(counter+1))throw TypeError('invalid fixture handoff')
  return seal({kind:'handoff',nonce:'local-handoff-'+(++counter),operation:fingerprint(op),recipient,issuedAt:now,expiresAt:now+ttl})
 }
 // This method is intentionally exposed only to the trusted fixture observer.
 function observe(original,reply,now){
  const op=snapshotInput(original),r=snapshotInput(reply)
  if(!validOp(op)||!time(now)||!exact(r,['status','record'])||!status(r.status)||
     !allowed(r.record,['opId','bodyHash','ticket'])||
     (Object.hasOwn(r.record,'opId')&&!text(r.record.opId))||
     (Object.hasOwn(r.record,'bodyHash')&&!hex(r.record.bodyHash))||
     (Object.hasOwn(r.record,'ticket')&&!text(r.record.ticket)))throw TypeError('invalid fixture observation')
  const bodyHash=r.record.bodyHash??null,opId=r.record.opId??null
  const outcome=r.status===200&&opId===op.id&&bodyHash===op.bodyHash?'confirmed':
    r.status===404?'unknown':'conflict'
  return seal({kind:'observation',operation:fingerprint(op),status:r.status,outcome,bodyHash,opId,observedAt:now})
 }
 function consume(input){
  const deny=reason=>({ok:false,decision:'HOLD',reason})
  try{
   // All fields, including both envelopes and both payloads, are copied exactly
   // once before any checks. No external object is read during HMAC verification
   // or the subsequent decision. Reject accessor/Proxy/cycle/etc without use.
   const x=snapshotInput(input)
   if(!exact(x,['original','candidate','recipient','now','handoff','evidence']))return deny('invalid handoff input')
   const {original,candidate,recipient,now,handoff,evidence}=x
   if(!validOp(original)||!validOp(candidate)||!text(recipient,128)||!time(now)||
      !validEnvelope(handoff,validHandoff)||!validEnvelope(evidence,validObservation))return deny('invalid handoff or observation shape')
   if(!verified(handoff)||!verified(evidence))return deny('untrusted source or changed evidence')
   // The same checked payloads are used below: no re-read from caller.
   const h=handoff.payload,e=evidence.payload,op=fingerprint(original)
   if(h.recipient!==recipient||h.operation!==op||e.operation!==op||fingerprint(candidate)!==op||
      !observationConsistent(e,original))return deny('operation/recipient/evidence mismatch')
   if(now<h.issuedAt||now>=h.expiresAt||e.observedAt<h.issuedAt||e.observedAt>now||now-e.observedAt>30000)
      return deny('expired or future evidence')
   if(seen.has(h.nonce))return deny('handoff already consumed')
   // One synchronous fixture process; no await between check and set.
   seen.add(h.nonce)
   return {ok:true,operation:op,observation:{operation:original,at:e.observedAt,
      status:e.status,outcome:e.outcome,authoritative:e.outcome==='confirmed'}}
  }catch{return deny('invalid or non-data handoff input')}
 }
 return {start,observe,consume}
}
