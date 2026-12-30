/** Local demonstration of authenticated observations and one-time handoff consumption.
 * No persistent store, distributed transaction, network write, or production trust.
 */
import {createHmac,randomBytes,timingSafeEqual,createHash} from 'node:crypto'
const hash=b=>createHash('sha256').update(b).digest('hex')
const canonical=x=>{
 if(x===null||typeof x!=='object')return JSON.stringify(x)
 if(Array.isArray(x))return '['+x.map(canonical).join(',')+']'
 return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}'
}
const fingerprint=o=>hash(canonical(o))
export function trustedFixtureAuthority(){
 const key=randomBytes(32)
 const seen=new Set()
 let counter=0
 function seal(payload) {
  const clean=JSON.parse(JSON.stringify(payload))
  const mac=createHmac('sha256',key).update(canonical(clean)).digest('hex')
  return {payload:clean,mac}
 }
 function verified(envelope){
  if(!envelope?.payload||typeof envelope.mac!=='string'||!/^[a-f0-9]{64}$/.test(envelope.mac))return false
  try{return timingSafeEqual(Buffer.from(envelope.mac,'hex'),Buffer.from(seal(envelope.payload).mac,'hex'))}catch{return false}
 }
 function start(original,recipient,now,ttl=30000){
  return seal({kind:'handoff',nonce:'local-handoff-'+(++counter),operation:fingerprint(original),recipient,issuedAt:now,expiresAt:now+ttl})
 }
 // This method is intentionally exposed only to the trusted fixture observer.
 function observe(original,reply,now){
  const status=reply.status
  const outcome=status===200 && reply.record?.opId===original.id &&
    reply.record?.bodyHash===original.bodyHash?'confirmed':
    status===404?'unknown':'conflict'
  return seal({kind:'observation',operation:fingerprint(original),status, outcome,
    bodyHash:reply.record?.bodyHash??null,opId:reply.record?.opId??null,observedAt:now})
 }
 function consume({original,candidate,recipient,now,handoff,evidence}){
  const deny=reason=>({ok:false,decision:'HOLD',reason})
  if(!verified(handoff)||!verified(evidence))return deny('untrusted source or changed evidence')
  const h=handoff.payload, e=evidence.payload, op=fingerprint(original)
  if(h.kind!=='handoff'||e.kind!=='observation'||h.recipient!==recipient||
     h.operation!==op||e.operation!==op||fingerprint(candidate)!==op)return deny('operation/recipient mismatch')
  if(!Number.isSafeInteger(now)||now<h.issuedAt||now>=h.expiresAt||
     e.observedAt<h.issuedAt||e.observedAt>now||now-e.observedAt>30000)return deny('expired or future evidence')
  if(seen.has(h.nonce))return deny('handoff already consumed')
  // The demo is a single synchronous trusted process with no await between check and set.
  seen.add(h.nonce)
  return {ok:true,operation:op,observation:{operation:original,at:e.observedAt,
    status:e.status,outcome:e.outcome,authoritative:e.outcome==='confirmed'}}
 }
 return {start,observe,consume}
}
