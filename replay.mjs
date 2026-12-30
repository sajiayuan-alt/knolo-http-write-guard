import assert from 'node:assert/strict'
import {spawn, spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,copyFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'
const here=dirname(fileURLToPath(import.meta.url))
const home=mkdtempSync(join(tmpdir(),'knolo-http-guard-'))
const pinnedProof=join(here,'proof')
const proof=join(pinnedProof,'local-replay')
const expectedPin={sha256:'8815c8a31f036aa23df06497de5b684d906e0cd63f440f0aff416c2aa95356b2',stateRoot:'sha256-c2f4c4f9fee730410c03b7c8310bf48ce51b8cb557023f719799d6e44c58da6c'}
const hash=b=>createHash('sha256').update(b).digest('hex')
const box=join(here,'node_modules/@knolo/box/bin/knolo-box.mjs')
const cli=join(here,'node_modules/@knolo/cli/bin/knolo.mjs')
const mcp=join(here,'node_modules/@knolo/mcp/bin/knolo-mcp.mjs')
function run(command,args,env,success=true) {
 const r=spawnSync(process.execPath,[command,...args],{encoding:'utf8',env,cwd:home,timeout:30000})
 assert.equal(r.error,undefined,'tool process did not execute successfully')
 assert(Number.isInteger(r.status),'tool process did not return a normal exit code')
 if(success) assert.equal(r.status,0,[command,...args,r.stderr,r.stdout].join('\n'))
 else assert.notEqual(r.status,0,'tampered proof unexpectedly accepted')
 return r.stdout
}
function build(id) {
 const dir=join(home,id)
 mkdirSync(dir); mkdirSync(join(dir,'managed'))
 const env={PATH:process.env.PATH??'',HOME:dir,XDG_CONFIG_HOME:join(dir,'xdg')}
 const config=join(dir,'box.json')
 run(box,['init','--config',config,'--skills',join(here,'skills'),'--managed-skills',join(dir,'managed'),'--agent','publisher'],env)
 run(box,['build','--config',config],env)
 const root=join(dir,'.knolo/box')
 const exported=join(dir,'export')
 mkdirSync(exported)
 run(box,['export','--config',config,'--out',exported,'--license','Apache-2.0'],env)
 const pins=JSON.parse(readFileSync(join(root,'pins.json'),'utf8'))
 const image=join(exported,'skills.v5')
 const policy=join(root,'policy.json')
 assert.equal(hash(readFileSync(image)),pins.scopes.skills.sha256)
 return {image,policy,pin:pins.scopes.skills,env}
}
let child
try {
 const stored=JSON.parse(readFileSync(join(pinnedProof,'pin.json'),'utf8'))
 assert.deepEqual(stored,expectedPin,'stored submission pin changed')
 assert.equal(hash(readFileSync(join(pinnedProof,'skills.v5'))),expectedPin.sha256,'stored submission image changed')
 const first=build('build1'), second=build('build2')
 assert.equal(first.pin.sha256,expectedPin.sha256,'rebuilt image differs from submission')
 assert.equal(first.pin.stateRoot,expectedPin.stateRoot,'rebuilt stateRoot differs from submission')
 assert.deepEqual(readFileSync(first.image),readFileSync(second.image))
 assert.equal(first.pin.stateRoot,second.pin.stateRoot)
 const recv=join(home,'receiver'), audit=join(recv,'audit')
 mkdirSync(recv); mkdirSync(audit)
 const env={PATH:process.env.PATH??'',HOME:recv,XDG_CONFIG_HOME:join(recv,'xdg')}
 const config=join(recv,'mount.json')
 const image=join(recv,'skills.v5'), policy=join(recv,'policy.json')
 copyFileSync(first.image,image);copyFileSync(first.policy,policy)
 const imageVerify=run(cli,['verify',image],env)
 run(cli,['mount','add','sha256:'+first.pin.sha256,'--path',image,'--policy',policy,'--config',config,'--id','skills','--agent','receiver','--audit-dir',audit],env)
 child=spawn(process.execPath,[mcp,'--config',config],{env,stdio:['pipe','pipe','pipe']})
 let seq=0
 const pending=new Map()
 let stderr=''
 child.stderr.on('data',b=>{stderr+=String(b)})
 const rl=createInterface({input:child.stdout})
 rl.on('line',line=>{
  let msg; try {msg=JSON.parse(line)}catch{return}
  const p=pending.get(msg.id); if(p){clearTimeout(p.timer);pending.delete(msg.id);p.resolve(msg)}
 })
 function rpc(method,params) {
  const id=++seq
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{pending.delete(id);reject(new Error('MCP timeout '+method+' '+stderr))},20000)
   pending.set(id,{resolve,timer})
   child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
  })
 }
 function notify(method){child.stdin.write(JSON.stringify({jsonrpc:'2.0',method})+'\n')}
 const initialized=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'http-guard-reviewer',version:'1.0.0'}})
 assert.equal(initialized.result.serverInfo.name,'knolo')
 notify('notifications/initialized')
 const tools=await rpc('tools/list',{})
 for(const name of ['knolo_search','knolo_get','knolo_verify','knolo_status']) assert(tools.result.tools.some(t=>t.name===name))
 mkdirSync(proof,{recursive:true})
 // Save only explicitly public data, redacted receipts, and image pins.
 // Fresh runs use a separate local directory; original proof stays untouched.
 copyFileSync(image,join(proof,'skills.v5'))
 copyFileSync(policy,join(proof,'policy.json'))
 writeFileSync(join(proof,'pin.json'),JSON.stringify({sha256:first.pin.sha256,stateRoot:first.pin.stateRoot},null,2)+'\n')
 writeFileSync(join(proof,'image-verify.json'),imageVerify)
 const cases=[
  ['ambiguity','deduplication contract original key','Duplicate-write guard'],
  ['conditional','strong validator conditional writes','Lost-update guard'],
  ['throttle','Retry-After deadline throttle','Throttle guard'],
  ['handoff','decision vocabulary receipt handoff','Handoff record'],
 ]
 const report=[]
 for(const [label,query,heading] of cases) {
  const s=await rpc('tools/call',{name:'knolo_search',arguments:{query,imageIds:['skills']}})
  assert.notEqual(s.result.isError,true,JSON.stringify(s))
  const data=s.result.structuredContent
  const hit=data.hits[0]
  assert.equal(hit.stateRoot,first.pin.stateRoot)
  const got=await rpc('tools/call',{name:'knolo_get',arguments:{imageId:hit.imageId,objectId:hit.objectId,stateRoot:hit.stateRoot}})
  assert.notEqual(got.result.isError,true)
  assert(got.result.structuredContent.content.includes(heading),JSON.stringify(got))
  const receipt=data.receipts[0].receiptId
  const bundle=join(recv,label+'.receipt.json')
  run(cli,['receipt','export',receipt,'--config',config,'--out',bundle,'--redact'],env)
  const verify=run(cli,['receipt','verify',bundle,'--pack',image],env)
  const cite=run(cli,['receipt','cite',bundle,'--pack',image],env)
  const v=JSON.parse(verify),c=JSON.parse(cite)
  assert.equal(v.ok,true)
  assert.equal(v.decision,'allow')
  assert.equal(v.redactedCaller,true)
  assert.equal(v.integrity,'record-and-replay')
  assert.equal(v.byteSha256,expectedPin.sha256)
  assert.equal(v.stateRoot,expectedPin.stateRoot)
  assert.equal(c.version,'knolo-verified-answer-v1')
  assert.equal(c.pack.byteSha256,expectedPin.sha256)
  assert.equal(c.pack.stateRoot,expectedPin.stateRoot)
  assert.equal(c.bundleSha256,'sha256-'+hash(readFileSync(bundle)))
  copyFileSync(bundle,join(proof,label+'.receipt.json'))
  writeFileSync(join(proof,label+'.verify.json'),verify)
  writeFileSync(join(proof,label+'.cite.json'),cite)
  report.push({query,heading,receipt,verified:v.ok})
 }
 // Tamper bytes and the query result independently. Both must fail verify.
 const altered=readFileSync(image);altered[altered.length-1]^=1
 const badImage=join(recv,'bad.v5');writeFileSync(badImage,altered)
 run(cli,['receipt','verify',join(proof,'ambiguity.receipt.json'),'--pack',badImage],env,false)
 const bad=JSON.parse(readFileSync(join(proof,'ambiguity.receipt.json'),'utf8'))
 bad.pack.stateRoot='sha256-'+'0'.repeat(64)
 const badReceipt=join(recv,'bad.json');writeFileSync(badReceipt,JSON.stringify(bad))
 run(cli,['receipt','verify',badReceipt,'--pack',image],env,false)
 console.log(JSON.stringify({byteIdenticalRebuild:true,wrongImageRejected:true,modifiedPinRejected:true,pin:first.pin.sha256,stateRoot:first.pin.stateRoot,queries:report},null,2))
} finally {if(child) child.kill();rmSync(home,{recursive:true,force:true})}
