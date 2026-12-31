import './no-codex.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { get } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { canonical, contains } from '../../src/contract.ts'
import { controllerDb, disposableRoot } from '../../src/controlled-policy.ts'
import { FactoryStore } from '../../src/store.ts'
import { startWeb } from '../../src/web-server.ts'

const root=canonical(process.cwd())
const parent=path.dirname(root)
const temp=canonical(tmpdir())
assert(path.dirname(parent)===temp && /^blitz-web-[a-z0-9]{6}$/i.test(path.basename(parent)) && contains(root,controllerDb))
mkdirSync(disposableRoot,{recursive:true})
const auth=path.join(temp,'codex-factory-auth-'+randomUUID().replaceAll('-',''))
mkdirSync(auth)
writeFileSync(path.join(auth,'auth.json'),'{}')
writeFileSync(path.join(auth,'config.toml'),'cli_auth_credentials_store = "file"')
process.env.BLITZ_AUTH_HOME=auth
const existing=path.join(parent,'warehouse-app')
const folder=path.join(parent,'studio-app')
mkdirSync(path.join(parent,'browser-app'))
mkdirSync(path.join(existing,'src'),{recursive:true})
mkdirSync(path.join(existing,'test'))
mkdirSync(folder)
writeFileSync(path.join(existing,'package.json'),'{"private":true,"type":"module"}')
writeFileSync(path.join(existing,'src','index.js'),'export const ready = () => true')
writeFileSync(path.join(existing,'test','smoke.test.js'),'import "../src/index.js"')
let store=new FactoryStore(controllerDb)
let server=await startWeb(store,process.argv[3])

async function actor() {
  const origin=server.origin
  const opened=await fetch(origin+'/api/session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({bootstrap:new URL(server.url).hash.slice(1)})})
  assert.equal(opened.status,200)
  const {session,csrf}=await opened.json()
  function request(url:string,data?:unknown,headers:Record<string,string>={},signal?:AbortSignal) {
    return fetch(origin+url,{method:data===undefined?'GET':'POST',signal,
      headers:{Authorization:'Bearer '+session,...(data===undefined?{}:{Origin:origin,'Content-Type':'application/json','X-Blitz-CSRF':csrf}),...headers},
      ...(data===undefined?{}:{body:JSON.stringify(data)})})
  }
  return {request,async call(url:string,data?:unknown,status=200,headers:Record<string,string>={}) {
    const response=await request(url,data,headers)
    const body=await response.json()
    assert.equal(response.status,status,JSON.stringify(body))
    return body
  }}
}
try {
  const mode=process.argv[2]
  const user=await actor()
  assert.equal((await fetch(server.origin+'/api/projects')).status,401)
  const home=await fetch(server.origin)
  assert.equal(home.status,200)
  assert.match(home.headers.get('Content-Security-Policy')??'',/frame-ancestors 'none'/)
  const wrongHost=await new Promise<number|undefined>((resolve,reject)=>{
    const request=get(server.origin+'/',{headers:{Host:'unexpected.test'}},response=>{
      response.resume()
      response.once('end',()=>resolve(response.statusCode))
    })
    request.once('error',reject)
  })
  assert.equal(wrongHost,403)
  assert.equal((await user.request('/api/projects',undefined,{Origin:'http://localhost:12345'})).status,403)
  assert.equal((await user.request('/api/session/lock',{}, {'X-Blitz-CSRF':'invalid'})).status,403)
  await user.call('/api/session',{bootstrap:new URL(server.url).hash.slice(1)},401)
  await user.call('/api/folder',{command:'unapproved'},400)
  await user.call('/api/onboarding',{path:root,kind:'existing',seconds:900,repairs:1},400)
  async function onboard(location:string, kind:string) {
    const proposed=await user.call('/api/onboarding',{path:location,kind,seconds:900,repairs:1})
    assert.equal(store.listProjects().length,kind==='existing'?0:1)
    await user.call('/api/approve',{id:proposed.id,approved:false},400)
    const approved=await user.call('/api/approve',{id:proposed.id,approved:true})
    await user.call('/api/approve',{id:proposed.id,approved:true},400)
    return approved
  }
  const warehouse=await onboard(existing,'existing')
  const studio=await onboard(folder,'node')
  assert.equal(readFileSync(path.join(existing,'src','index.js'),'utf8'),'export const ready = () => true')
  assert.notEqual(warehouse.location,warehouse.worktree)
  const projects=await user.call('/api/projects')
  assert.equal(projects.length,2)
  const provider=await user.call('/api/provider')
  assert.equal(provider.executionHome,'dedicated-home-validated')
  assert(!JSON.stringify(provider).includes(auth))
  const p='/api/projects/'+warehouse.id
  const other='/api/projects/'+studio.id
  const one=await user.call(p+'/conversations',{title:'Inventory improvements'})
  const two=await user.call(other+'/conversations',{title:'Studio design'})
  const thread=p+'/conversations/'+one.id
  await user.call(other+'/conversations/'+one.id,undefined,400)
  await user.call(thread+'/title',{title:'Inventory improvements'})
  await user.call(thread+'/attachment',{name:'fake.pdf',base64:'aGVsbG8='},400)
  const attached=await user.call(thread+'/attachment',{name:'notes.md',base64:'aGVsbG8='})
  assert.equal(attached.attachments[0].processing,'unsupported')
  assert.equal(attached.attachments[0].size,5)
  await user.call(thread+'/task',{request:'Show a catalogue'},400)
  const req={request:'Show a catalogue',acknowledgeAttachments:true}
  const drafted=await user.call(thread+'/task',req)
  assert.equal(store.listTasks().length,0)
  const snapshotFile=path.join(warehouse.worktree,'src','index.js')
  const previous=readFileSync(snapshotFile)
  writeFileSync(snapshotFile,'export const ready = () => false')
  assert.equal((await user.call('/api/approve',{id:drafted.id,approved:true,option:'queue'},400)).error,'APPROVAL_CHANGED')
  writeFileSync(snapshotFile,previous)
  const fresh=await user.call(thread+'/task',req)
  const feed=await user.request('/api/events')
  assert.equal(feed.status,200)
  const reader=feed.body!.pipeThrough(new TextDecoderStream()).getReader()
  const initial=(await reader.read()).value!
  assert.match(initial,/id: /)
  assert(!initial.includes(auth))
  const approved=await user.call('/api/approve',{id:fresh.id,approved:true,option:'queue'})
  await user.call('/api/approve',{id:fresh.id,approved:true,option:'queue'},400)
  const changed=(await reader.read()).value!
  assert(changed.includes(approved.taskId) && changed.includes('queued'))
  assert.notEqual(changed.split('\n')[0],initial.split('\n')[0])
  await reader.cancel()
  const registered=store.task(approved.taskId)
  assert.equal(registered.state,'queued')
  assert.equal(registered.runs.length,0)
  assert.match(registered.queueApproval!.approvedContentsHash!,/^[a-f0-9]{64}$/)
  const task=p+'/tasks/'+approved.taskId
  await user.call(other+'/tasks/'+approved.taskId,undefined,403)
  await user.call(task+'/run',{approved:false,revision:registered.revision,contractHash:registered.queueApproval!.contractHash},409)
  await user.call(task+'/review',{approved:true,revision:registered.revision,contractHash:registered.queueApproval!.contractHash},409)
  await user.call(task+'/file',{path:'../registry.sqlite'},400)
  const output=await user.call(task)
  assert(!JSON.stringify(output).includes(auth))
  assert.equal(output.state,'queued')

  await server.close()
  store.close()
  store=new FactoryStore(controllerDb)
  server=await startWeb(store,process.argv[3])
  if(mode==='browser') {
    console.log(JSON.stringify({url:server.url,projectId:warehouse.id,otherProjectId:studio.id,conversationId:one.id,taskId:approved.taskId,
      chosenFolder:path.join(parent,'browser-app')}))
    await new Promise(resolve=>process.stdin.once('data',resolve))
  } else {
    const reconnected=await actor()
    assert.equal((await reconnected.call(thread)).requests[0].text,req.request)
    assert.equal((await reconnected.call(other+'/conversations'))[0].id,two.id)
    const resumedFeed=await reconnected.request('/api/events')
    const snapshot=resumedFeed.body!.getReader()
    assert(Buffer.from((await snapshot.read()).value!).toString().includes(approved.taskId))
    await snapshot.cancel()
    writeFileSync(snapshotFile,'export const changedAfterQueue = true')
    await reconnected.call(task+'/run',{approved:true,revision:registered.revision,contractHash:registered.queueApproval!.contractHash})
    for(let attempt=0;attempt<80&&!store.task(approved.taskId).scheduleIssue;attempt++) await delay(75)
    const refused=store.task(approved.taskId)
    assert.equal(refused.scheduleIssue?.code,'NATIVE_APPROVAL')
    assert.equal(refused.claim,null)
    assert.equal(refused.runs.length,0)
    await reconnected.call('/api/session/lock',{})
    assert.equal((await reconnected.request('/api/projects')).status,401)
  }
} finally {
  await server.close()
  store.close()
  assert(path.dirname(auth)===temp && /^codex-factory-auth-[a-f0-9]{32}$/.test(path.basename(auth)) && canonical(auth)===auth)
  rmSync(auth,{recursive:true,force:true})
}
