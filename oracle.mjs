/**
 * A declarative model of the documented local decision contract.
 * Does not import policy.mjs, evidence.mjs, helpers or implementation branches.
 * It operates on abstract scenarios, not JS request objects. Finite model only.
 */
const safe=new Set(['GET','HEAD','OPTIONS'])
const terminal=new Map([['conflict','HOLD']])
const response=new Map([[412,'REFRESH'],[428,'REFRESH'],[200,'HOLD'],[500,'HOLD']])
const statusOK=new Set([null,429,503])
export const axes = {
 method:['GET','HEAD','OPTIONS','POST','PATCH','PUT','DELETE'],
 outcome:['unknown','confirmed','not-applied','conflict'],
 status:[null,200,412,428,429,503,500],
 protection:['none','dedup','expired','expires-at-delay','wrong-operation','if-match','weak-tag','changed-tag'],
 budget:['open','exhausted','expired','short','exact-delay-boundary'],
 delay:['missing','zero','one','three'],
 authority:[true,false]
}
const values={
 budget:{open:{deadline:3000,remaining:2},exhausted:{deadline:3000,remaining:0},expired:{deadline:1000,remaining:2},short:{deadline:1500,remaining:2},'exact-delay-boundary':{deadline:2000,remaining:2}},
 delay:{missing:null,zero:1000,one:2000,three:4000},
 expiry:{dedup:5000,expired:1000,'expires-at-delay':2000,'wrong-operation':5000}
}
export function oracle(s) {
 const b=values.budget[s.budget],now=1000
 const trustedResult=s.authority && s.status===200
 const strongConditional=['PUT','DELETE'].includes(s.method)&&s.protection==='if-match'
 const deduplicated=['dedup','expires-at-delay'].includes(s.protection)
 const read=safe.has(s.method)
 const pacing=s.status===429||s.status===503
 const when=pacing?values.delay[s.delay]:now
 // Priority rows from the published contract: invalid inputs/terminal evidence
 // precede retry policy. The timing rules describe allowable intervals.
 const rules=[
  [b.deadline<=now,'HOLD'],
  [s.outcome==='confirmed',trustedResult?'DONE':'HOLD'],
  [s.outcome==='not-applied'&&!s.authority,'HOLD'],
  [terminal.has(s.outcome),terminal.get(s.outcome)],
  [response.has(s.status),response.get(s.status)],
  [!statusOK.has(s.status),'HOLD'],
  [b.remaining===0,'HOLD'],
  [!read&&!strongConditional&&!deduplicated,'RECONCILE'],
  [when===null||when>=b.deadline,'HOLD'],
  [!read&&!strongConditional&&when>=values.expiry[s.protection],'HOLD'],
  [when>now,'WAIT']
 ]
 return rules.find(([condition])=>condition)?.[1]??'RETRY'
}
export function *scenarios() {
 const names=Object.keys(axes)
 function *walk(index,s){
   if(index===names.length){yield s;return}
   const key=names[index]
   for(const value of axes[key])yield*walk(index+1,{...s,[key]:value})
 }
 yield*walk(0,{})
}
/** Convert independent logical axes to fixture inputs; hash data literals are fixed
 * synthetically, not derived by the implementation descriptor under test. */
export function makeFixture(s) {
 const now=1000, keyHash='c'.repeat(64)
 const tag=s.protection==='weak-tag'?'W/"v1"':'"v1"'
 const original={id:'fixture-op',target:'https://example.invalid/tickets',method:s.method,bodyHash:'a'.repeat(64),keyHash,tag,scopeDigest:'b'.repeat(64)}
 const dedup=Object.hasOwn(values.expiry,s.protection), conditional=['if-match','weak-tag','changed-tag'].includes(s.protection)
 const contract=dedup?
  {operation:s.protection==='wrong-operation'?{...original,id:'other'}:original,observedAt:now,reference:'synthetic documentation',kind:'dedup',expiresAt:values.expiry[s.protection]}:
  conditional?{operation:original,observedAt:now,reference:'synthetic documentation',kind:'if-match'}:null
 const retryAfter={missing:undefined,zero:'0',one:'1',three:'3'}[s.delay]
 return {original,candidate:{...original},observation:{operation:original,at:now,status:s.status,outcome:s.outcome,authoritative:s.authority,
   currentTag:s.protection==='changed-tag'?'"v2"':tag,retryAfter},contract,budget:{now,...values.budget[s.budget]}}
}
export function inspectAgainst(decide,stopAfterMismatch=false) {
 let checked=0,mismatches=0
 const expectedCounts={},actualCounts={},examples=[]
 for(const s of scenarios()){
   const expected=oracle(s)
   let actual
   try{actual=decide(makeFixture(s)).decision}catch{actual='THREW'}
   checked++
   expectedCounts[expected]=(expectedCounts[expected]??0)+1
   actualCounts[actual]=(actualCounts[actual]??0)+1
   if(expected!==actual){mismatches++;if(examples.length<8)examples.push({s,expected,actual});if(stopAfterMismatch)break}
 }
 return {checked,mismatches,expectedCounts,actualCounts,examples}
}
