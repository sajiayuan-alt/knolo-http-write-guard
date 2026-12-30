/**
 * A read-only decision and knowledge-provenance gate.
 * No HTTP request, model, credential, side effect, or automatic retry.
 */
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join, dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {decide} from './evidence.mjs'
import {snapshotInput} from './input-data.mjs'
const here=dirname(fileURLToPath(import.meta.url))
const cli=join(here,'node_modules/@knolo/cli/bin/knolo.mjs')
const pin={byteSha256:'8815c8a31f036aa23df06497de5b684d906e0cd63f440f0aff416c2aa95356b2',stateRoot:'sha256-c2f4c4f9fee730410c03b7c8310bf48ce51b8cb557023f719799d6e44c58da6c'}
const rules={
 ambiguity:['deduplication contract original key','sha256-dafb2e378651034248f30cf43530197ced5d8a43f3b5562ea03737c9e17ff4d9'],
 conditional:['strong validator conditional writes','sha256-9f2e202fb47739285b818cf41f78528744cf193908e02607ef3dd30118c23cdf'],
 throttle:['Retry-After deadline throttle','sha256-7e1f73be5a139a09a9ac2495b49c4b112641d7be0179842adf05fbb269fb99c4'],
 handoff:['decision vocabulary receipt handoff','sha256-d742eedbb2c25583b2ac564df8de9711accce4c1c6f5f32ce0a50b6cc2f3c8ae']
}
const hash=b=>createHash('sha256').update(b).digest('hex')
function run(args){
 const result=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',maxBuffer:1024*1024,timeout:30000})
 if(result.status!==0)throw Error('verification/citation failed')
 return JSON.parse(result.stdout)
}
function selected(input){
 const out=['ambiguity','handoff']
 if(['PUT','DELETE'].includes(input?.original?.method)||[412,428].includes(input?.observation?.status))out.push('conditional')
 if([429,503].includes(input?.observation?.status))out.push('throttle')
 return out
}
export function guard(input,proofDir=join(here,'proof')){
  try{
    input=snapshotInput(input)
    const image=join(proofDir,'skills.v5')
    if(hash(readFileSync(image))!==pin.byteSha256)throw Error('image pin mismatch')
    const references=[]
    for(const name of selected(input)){
      const file=join(proofDir,name+'.receipt.json')
      const bytes=readFileSync(file); const receipt=JSON.parse(bytes)
      const [query,objectId]=rules[name]
      if(receipt.redacted?.caller!==true||receipt.pack?.byteSha256!==pin.byteSha256||
         receipt.pack?.stateRoot!==pin.stateRoot||receipt.receipt?.query!==query||
         receipt.receipt?.returned?.[0]?.objectId!==objectId)throw Error('wrong evidence scope or pin')
      const verification=run(['receipt','verify',file,'--pack',image])
      if(verification.ok!==true||verification.decision!=='allow'||verification.redactedCaller!==true||
         verification.integrity!=='record-and-replay'||verification.byteSha256!==pin.byteSha256||
         verification.stateRoot!==pin.stateRoot)throw Error('receipt verification mismatch')
      const cite=run(['receipt','cite',file,'--pack',image])
      // Refuse a file that changed during the check.
      if(hash(readFileSync(file))!==hash(bytes)||cite.version!=='knolo-verified-answer-v1'||
         cite.bundleSha256!=='sha256-'+hash(bytes)||cite.pack.byteSha256!==pin.byteSha256||
         cite.pack.stateRoot!==pin.stateRoot)throw Error('citation mismatch')
      references.push({rule:name,objectId,receiptId:verification.receiptId,...cite})
    }
    const evaluation=decide(input)
    return {decision:evaluation.decision,reason:evaluation.reason,
      ...(evaluation.earliest===undefined?{}:{earliest:evaluation.earliest}),
      rules:references,knowledgeVerified:true,remoteOutcomeVerified:false,executionAuthorized:false}
  }catch{
    return {decision:'HOLD',reason:'Required pinned knowledge verification failed',
      rules:[],knowledgeVerified:false,remoteOutcomeVerified:false,executionAuthorized:false}
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 let input
 try{if(process.argv.length!==3)throw Error();input=JSON.parse(readFileSync(process.argv[2],'utf8'))}
 catch{console.log(JSON.stringify({decision:'HOLD',reason:'Invalid input JSON',rules:[],knowledgeVerified:false,remoteOutcomeVerified:false,executionAuthorized:false}));process.exitCode=2}
 if(process.exitCode!==2){const out=guard(input);console.log(JSON.stringify(out,null,2));if(!out.knowledgeVerified)process.exitCode=2}
}
