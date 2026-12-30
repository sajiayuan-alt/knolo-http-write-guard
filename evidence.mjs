// Public illustrative adapter: untrusted or inconsistent shape is held.
// Authentication / authority of the observation remains the caller's duty.
import {createHash} from 'node:crypto'
import {assess} from './policy.mjs'
import {plainRecord,snapshotInput} from './input-data.mjs'
/** Public text helper: callers own canonical UTF-8 byte representation. */
export const digest = data => {
 if(typeof data!=='string')throw new TypeError('digest requires a primitive UTF-8 string')
 return createHash('sha256').update(data,'utf8').digest('hex')
}
const hold = reason => ({decision:'HOLD',reason})
const methods = new Set(['GET','HEAD','OPTIONS','POST','PATCH','PUT','DELETE'])
const str = x => typeof x==='string' && x.length>0 && x.length<=8192
const hex = x => typeof x==='string' && /^[0-9a-f]{64}$/.test(x)
const ms = x => Number.isSafeInteger(x) && x>=0
const keysOnly=(o,allowed)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&
  (Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null)&&
  Reflect.ownKeys(o).every(k=>typeof k==='string'&&allowed.includes(k))
const opKeys=['id','target','method','bodyHash','keyHash','tag','scopeDigest']
const validOp = o => keysOnly(o,opKeys)&&Reflect.ownKeys(o).length===opKeys.length&&
  str(o.id) && str(o.target) && methods.has(o.method) && hex(o.bodyHash) &&
  (o.keyHash===null || hex(o.keyHash)) && (o.tag===null || str(o.tag)) && hex(o.scopeDigest)
const same = (a,b) => validOp(a) && validOp(b) && opKeys.every(k=>a[k]===b[k])
/** Caller includes tenant/account, principal, and every additional semantic header
 * in a canonical non-secret scope label/digest. No implicit scope; do not hash raw credentials.
 */
export function describe(input) {
 input=plainRecord(input)
 if(!keysOnly(input,['id','target','method','body','key','tag','scopeDigest']))
   throw new TypeError('unknown descriptor field')
 const {id,target,method,body='',key=null,tag=null,scopeDigest}=input
 // Primitive strings only; reject object payloads before crypto, including
 // proxies, accessors, binary-object subclasses and revoked proxies.
 if(typeof body!=='string'||(key!==null&&typeof key!=='string'))
   throw new TypeError('body and key require primitive UTF-8 strings (key may be null)')
 const operation={id,target,method,bodyHash:digest(body),keyHash:key===null?null:digest(key),tag,scopeDigest}
 if(!validOp(operation))throw new TypeError('invalid or missing explicit operation scope')
 return operation
}
export function parseRetryAfter(value,now) {
 if (!ms(now)||typeof value!=='string') return null
 if (/^\d+$/.test(value)) {
   const seconds=Number(value), result=now+seconds*1000
   return Number.isSafeInteger(seconds)&&ms(result)?result:null
 }
 // Deliberately accept the modern IMF-fixdate format only; no Date.parse permissive fallbacks.
 if (!/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d\d (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d\d:\d\d:\d\d GMT$/.test(value)) return null
 const t=Date.parse(value)
 return ms(t)&&new Date(t).toUTCString()===value?t:null
}
/** Compare candidate, original and trusted observations, never naked user booleans. */
export function decide(input={}) {
 try{return decideData(snapshotInput(input))}catch{return hold('invalid or non-data input')}
}
function decideData(input={}) {
 if (!keysOnly(input,['original','candidate','observation','contract','budget'])) return hold('unknown input field')
 const {original,candidate,observation,contract,budget}=input
 if (!same(original,candidate)) return hold('operation fields differ')
 if (!keysOnly(budget,['now','deadline','remaining'])||!ms(budget.now)||!ms(budget.deadline)||budget.now>=budget.deadline||
      !Number.isSafeInteger(budget.remaining)||budget.remaining<0) return hold('invalid budget')
 if (!keysOnly(observation,['operation','at','status','outcome','authoritative','currentTag','retryAfter'])||!same(original,observation.operation)||!ms(observation.at)||
       observation.at>budget.now||budget.now-observation.at>30_000) return hold('unbound or stale observation')
 if (!['unknown','not-applied','confirmed','conflict'].includes(observation.outcome)) return hold('unknown outcome')
 const s=observation.status
 if (s!==null && (!Number.isInteger(s)||s<100||s>599)) return hold('invalid status')
 if (observation.outcome==='confirmed' && (!Number.isInteger(s)||s<200||s>=300||observation.authoritative!==true))
   return hold('confirmation needs consistent authoritative evidence')
 if (observation.outcome==='not-applied' && observation.authoritative!==true)
   return hold('absence requires authoritative observation')
 if(contract!==undefined&&contract!==null&&!keysOnly(contract,['operation','observedAt','reference','kind','expiresAt']))return hold('unknown contract field')
 const validContract=contract && same(original,contract.operation) &&
   ms(contract.observedAt)&&contract.observedAt<=budget.now&&budget.now-contract.observedAt<=30_000 &&
   str(contract.reference)
 // Explicit authority is still out of scope. This only binds validated claims to an operation.
 const conditionalSupported=Boolean(validContract&&contract.kind==='if-match'&&candidate.tag!==null)
 const dedupContract=Boolean(validContract&&contract.kind==='dedup'&&candidate.keyHash!==null&&
    ms(contract.expiresAt)&&contract.expiresAt>budget.now)
 const r=assess({method:candidate.method,outcome:observation.outcome,status:s,
  now:budget.now,deadline:budget.deadline,remaining:budget.remaining,originalTag:original.tag,currentTag:observation.currentTag,
  conditionalSupported,dedupContract,keyExpiresAt:dedupContract?contract.expiresAt:undefined,
  samePayload:true,sameTarget:true,sameKey:original.keyHash!==null,
  retryAt:(s===429||s===503)?parseRetryAfter(observation.retryAfter,observation.at):undefined})
 // A GET before retry is evidence, not a lock or proof that no concurrent request occurred.
 return r
}
