import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { assert, canonical, contains, FactoryError, overlaps } from './contract.ts'
import { FactoryStore } from './store.ts'
import { controllerDb } from './controlled-policy.ts'
import { createNodeStarter, reactStarter, starterTarget } from './project-starter.ts'
import { inspectLocalProject, prepareLocalProject } from './local-onboarding.ts'
import { artifactBytes, digest, directoryIdentity } from './execution-adapter.ts'
import { applicationPath } from './local-development.ts'
import { executionConfiguration } from './execution-readiness.ts'
import { queueReport, runScheduler } from './scheduler.ts'
import { enqueueWithPackagePreflight } from './operator-workflow.ts'
import { deliveryReport, retainedStaticExport } from './delivery.ts'
import { serveBrowserAssets } from './package-browser-worker.ts'
import { manifest } from './workspace-effects.ts'
import { cliProvider } from './web-provider.ts'
import { webState } from './web-state.ts'

const token = () => randomBytes(32).toString('hex')
const sameToken = (left: unknown, right: string) => typeof left === 'string' &&
  /^[a-f0-9]{64}$/.test(left) && timingSafeEqual(Buffer.from(left),Buffer.from(right))
const text = (value:unknown, limit:number) => {
  assert(typeof value==='string' && value.trim() && value.length<=limit,'INVALID_INPUT','Provide a value within the displayed limit.')
  return value.trim()
}
const failure = (error:unknown) => error instanceof FactoryError && /^[A-Z0-9_]+$/.test(error.code) ? error.code : 'CONTROLLER_ERROR'
const executeFile = promisify(execFile)
const ttl = 15*60_000
const jsonLimit = 2_900_000

async function input(req:IncomingMessage, fields:string[]) {
  assert(req.headers['content-type']==='application/json','REQUEST_TYPE','Expected application/json.')
  const blocks:Buffer[] = []
  let length=0
  for await (const chunk of req) {
    length+=chunk.length
    if(length>jsonLimit) {
      req.destroy()
      throw new FactoryError('REQUEST_LIMIT','Request exceeds the upload limit.')
    }
    blocks.push(chunk)
  }
  let value
  try {value=JSON.parse(Buffer.concat(blocks).toString('utf8'))} catch {throw new FactoryError('INVALID_INPUT','Invalid request.')}
  assert(value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).every(key=>fields.includes(key)),
    'INVALID_INPUT','Request contains unrecognized fields.')
  return value
}

function assets(dist:string) {
  const root=canonical(dist)
  const files=new Map<string,{body:Buffer;type:string}>()
  const types:Record<string,string>={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'}
  for (const folder of ['', 'assets']) {
    const dir=path.join(root,folder)
    for (const name of readdirSync(dir)) {
      const type=types[path.extname(name)]
      if(type) files.set('/'+(folder?folder+'/':'')+name,{body:artifactBytes(dir,name),type})
    }
  }
  assert(files.has('/index.html'),'WEB_BUILD','Build the graphical app first.')
  return files
}

type Task = ReturnType<FactoryStore['task']>
type Entry = {dispose:()=>void; timer:ReturnType<typeof setTimeout>}
const publicGates = (execution:NonNullable<Task['runs'][number]['execution']>) => (execution.controlled?.phases??[])
  .filter(phase=>phase.phase==='quality').map(phase=>phase.result as {gate:string;status:string})
  .map(({gate,status})=>({gate,status}))

export async function startWeb(store:FactoryStore, dist:string) {
  const staticFiles=assets(dist)
  if(!store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='web_conversations'").get()) {
    const destination=path.join(store.directory,'before-web-'+randomUUID()+'.sqlite')
    await backup(store.db,destination)
    const copy=new DatabaseSync(destination,{readOnly:true})
    try {assert(copy.prepare('PRAGMA quick_check').get()?.quick_check==='ok','WEB_BACKUP','Registry backup verification failed.')}
    finally {copy.close()}
  }
  const history=webState(store)
  const bootstrap=token()
  let bootUntil=Date.now()+5*60_000
  let session=''
  let sessionUntil=0
  let csrf=''
  let origin=''
  let picking=false
  const selections=new Map<string,{path:string;until:number}>()
  const proposals=new Map<string,{until:number;commit:(approved:boolean, option:unknown)=>unknown}>()
  const previews=new Set<Entry>()
  const streams=new Set<ServerResponse>()
  const shutdown=new AbortController()
  let operation:{id:string;abort:AbortController;promise:Promise<unknown>}|undefined
  let operationIssue:{taskId:string;code:string}|undefined
  let sequence=0
  const epoch=randomUUID()
  let snapshotBody=''

  function enqueueBackground(id:string, work:(signal:AbortSignal)=>Promise<unknown>) {
    assert(!operation,'SCHEDULER_BUSY','Wait for the current local operation.')
    operationIssue=undefined
    const abort=new AbortController()
    const promise=Promise.resolve().then(()=>work(abort.signal)).catch(error=>{
      operationIssue={taskId:id,code:failure(error)}
      history.report(id,'blocked',failure(error))
    }).finally(()=>{operation=undefined})
    operation={id,abort,promise}
  }
  function view() {
    const report=queueReport(store)
    return {...report,tasks:report.tasks.map(task=>{
      const last=store.task(task.id).runs.at(-1)?.execution
      const plan=last?.controlled?.phases.findLast(phase=>phase.phase==='plan')
      const observed=plan?.result as {delegation?:{spawned?:number;completed?:number;pending?:number}}|undefined
      return {...task, quality:last?publicGates(last):[], delegated:observed?.delegation,
        specialistLimit:last?.controlled?.specialists}
    }),operation:operation?.id,operationIssue}
  }
  function publish() {
    if(!streams.size) return
    if(Date.now()>sessionUntil) return endStreams()
    let body:string
    try {body=JSON.stringify(view())} catch {return endStreams()}
    if(body===snapshotBody) return
    snapshotBody=body
    const event='id: '+epoch+':'+(++sequence)+'\ndata: '+body+'\n\n'
    for(const stream of streams) {
      if(stream.writableLength>512*1024) stream.end()
      else stream.write(event)
    }
  }
  function endStreams() {
    for(const stream of streams) stream.end()
    streams.clear()
  }
  function proposal(commit:(approved:boolean,option:unknown)=>unknown) {
    for(const [id, value] of proposals) if(value.until<Date.now()) proposals.delete(id)
    assert(proposals.size<32,'PROPOSAL_LIMIT','Too many pending approvals. Wait for an approval to expire.')
    const id=token()
    proposals.set(id,{commit,until:Date.now()+ttl})
    return id
  }
  function approvedProject(id:string) {
    const project=store.lookup(id)
    assert(project.validation.status==='valid' && project.validation.contract,'CONTRACT_NOT_READY','The project contract needs review.')
    return {...project,contract:project.validation.contract}
  }
  function identity(projectId:string,id:string,body:any) {
    const project=approvedProject(projectId)
    const task=store.task(id)
    const run=task.runs.at(-1)
    assert(task.projectId===projectId && run?.id===body.runId && run?.execution?.id===body.executionId &&
      task.revision===body.revision && run?.execution?.contractHash===body.contractHash &&
      project.validation.hash===body.contractHash,
    'REVISION_CONFLICT','Reload this task and review its current evidence.')
    return {projectId,runId:run!.id,executionId:run!.execution!.id,revision:task.revision}
  }
  function projectView(id:string) {
    const project=store.lookup(id)
    const c=project.validation.contract
    let location=project.root
    if(c?.verification?.version===3) {
      try {location=JSON.parse(artifactBytes(c.reporting.state_root,'onboarding.json').toString('utf8')).original ?? location}
      catch { /* The canonical registered source remains available. */ }
    }
    return {id,name:c?.project.name??path.basename(project.root),location,worktree:c?.execution?.cwd,
      status:project.validation.status,stack:c?.stack.components.map((item:{name:string})=>item.name)??[],
      contractHash:project.validation.hash,delegation:c?.expertise.delegation.mode,limits:c?.limits,
      gates:c?.quality.gates.map((g:{id:string;required:boolean})=>({id:g.id,required:g.required}))??[],
      skills:c?.expertise.skills.map((skill:{id:string})=>skill.id)??[]}
  }
  function delivery(projectId:string,id:string) {
    const task=store.task(id)
    assert(task.projectId===projectId,'PROJECT_SCOPE','Task belongs to a different project.')
    const report=deliveryReport(store,id)
    return {...report,gates:report.gates.map(gate=>({...gate,files:gate.files.map(({sha256})=>({sha256})),
      screenshots:gate.screenshots.map(({width,height,sha256},index)=>({width,height,sha256,index}))}))}
  }
  function json(res:ServerResponse,data:unknown,status=200) {
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data))
  }
  async function route(req:IncomingMessage,res:ServerResponse) {
    const address=new URL(origin)
    assert(req.socket.remoteAddress==='127.0.0.1' && req.headers.host===address.host &&
      (!req.headers.origin || req.headers.origin===origin) &&
      (!req.headers['sec-fetch-site'] || ['same-origin','none'].includes(req.headers['sec-fetch-site'])),
    'LOCAL_ORIGIN','Invalid local origin.')
    const url=new URL(req.url??'/',origin)
    assert(url.origin===origin && !url.search && !url.username && !url.password,'INVALID_PATH','Use a local operator route.')
    const name=url.pathname
    const method=req.method
    if(method==='GET' && !name.startsWith('/api/')) {
      const asset=staticFiles.get(name==='/'?'/index.html':name)
      if(!asset) return res.writeHead(404).end()
      return res.writeHead(200,{'Content-Type':asset.type}).end(asset.body)
    }
    if(method==='POST') assert(req.headers.origin===origin,'LOCAL_ORIGIN','Missing local request origin.')
    if(name==='/api/session' && method==='POST') {
      const body=await input(req,['bootstrap'])
      assert(Date.now()<bootUntil && sameToken(body.bootstrap,bootstrap),'SESSION_REQUIRED','Open a fresh launcher link.')
      bootUntil=0
      session=token()
      csrf=token()
      sessionUntil=Date.now()+8*60*60_000
      return json(res,{session,csrf})
    }
    const bearer=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
    assert(session && Date.now()<sessionUntil && sameToken(bearer,session),'SESSION_REQUIRED','Open the local launcher link.')
    if(method==='POST') assert(sameToken(req.headers['x-blitz-csrf'],csrf),'CSRF','Local action token is invalid.')
    if(name==='/api/session/lock' && method==='POST') {
      session=''; csrf=''; endStreams(); return json(res,{locked:true})
    }
    if(name==='/api/events' && method==='GET') {
      assert(streams.size<8,'STREAM_LIMIT','Close unused workspace tabs.')
      res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'})
      const initial=JSON.stringify(view())
      res.write('id: '+epoch+':'+(++sequence)+'\ndata: '+initial+'\n\n')
      streams.add(res)
      res.on('close',()=>streams.delete(res))
      return
    }
    if(name==='/api/projects' && method==='GET') return json(res,store.listProjects().map(project=>projectView(project.id)))
    if(name==='/api/provider' && method==='GET') return json(res,cliProvider.status())
    if(name==='/api/approve' && method==='POST') {
      const body=await input(req,['id','approved','option'])
      assert(body.approved===true,'APPROVAL_REQUIRED','Confirm the reviewed scope.')
      const entry=proposals.get(body.id)
      assert(entry && Date.now()<entry.until,'APPROVAL_EXPIRED','Prepare a fresh scope.')
      proposals.delete(body.id)
      return json(res,await entry.commit(true,body.option))
    }
    if(name==='/api/folder' && method==='POST') {
      await input(req,[])
      assert(!picking && process.platform==='win32','FOLDER_PICKER','Folder picker unavailable.')
      picking=true
      try {
        const powershell=path.join(process.env.SystemRoot!,'System32','WindowsPowerShell','v1.0','powershell.exe')
        const result=await executeFile(powershell,['-NoProfile','-STA','-File',fileURLToPath(new URL('./web-folder.ps1',import.meta.url))],
          {timeout:120000,maxBuffer:8192,encoding:'utf8',signal:shutdown.signal})
        const chosen=JSON.parse(result.stdout)
        if(chosen===null) return json(res,{cancelled:true})
        const selected=canonical(text(chosen,320))
        selections.clear()
        const id=token()
        selections.set(id,{path:selected,until:Date.now()+ttl})
        return json(res,{id,path:selected})
      } finally {picking=false}
    }
    if(name==='/api/onboarding' && method==='POST') {
      const body=await input(req,['selection','path','kind','seconds','repairs','provision','browser','skill'])
      const selection=selections.get(body.selection)
      assert(!body.selection || selection && Date.now()<selection.until,'SELECTION_EXPIRED','Choose the folder again.')
      const location=path.resolve(selection?.path??text(body.path,320))
      assert(path.isAbsolute(selection?.path??body.path) && canonical(location)===location &&
        !overlaps(path.dirname(store.directory),location) &&
        !store.listProjects().some(p=>p.roots.some(root=>overlaps(root,location))),
      'LOCAL_SCOPE','Choose a canonical local folder outside factory and registered paths.')
      const roots=()=>store.listProjects().flatMap(p=>p.roots)
      const kind=body.kind
      assert(['existing','node','react'].includes(kind),'INVALID_INPUT','Select an onboarding mode.')
      const dirId=directoryIdentity(location)
      if(kind!=='existing') starterTarget(location,roots())
      const starter=kind==='react'?reactStarter():undefined
      const inspected=kind==='existing'?inspectLocalProject(location):starter?.reviewed
      const gates=inspected?.commands??[{id:'syntax',seconds:15},{id:'test-1',seconds:45}]
      const seconds=body.seconds
      const repairs=body.repairs
      const install=body.provision===true?'registry':undefined
      const browser=body.browser===true
      assert(inspected && !inspected.blockers.length || !inspected,'LOCAL_SCOPE',inspected?.blockers.join('\n')??'Project has blockers.')
      assert(Number.isSafeInteger(seconds) && seconds>=gates.reduce((sum,gate)=>sum+gate.seconds,120) &&
        seconds<=3600 && [0,1].includes(repairs),'EXECUTION_BUDGET','Choose a sufficient budget up to one hour and zero or one repair.')
      assert(!install || inspected?.provisioning,'PACKAGE_APPROVAL','This source has no approved npm lock.')
      assert(!inspected?.packageProject || install || inspected.packageProject.installed && !inspected.packageProject.missingTools.length,
        'PACKAGE_APPROVAL','Review locked npm provisioning or reuse existing verified tools.')
      assert(!inspected?.packageBrowser || browser,'BROWSER_APPROVAL','Approve the reviewed host Edge gate.')
      const skills=body.skill===true && starter?starter.reviewed.skills.map(item=>item.path):[]
      const id=proposal(()=>{
        assert(dirId===directoryIdentity(location) && !roots().some(root=>overlaps(root,location)),
          'LOCAL_SCOPE','Project location or ownership changed.')
        if(kind==='node') createNodeStarter(location,roots())
        const source=starter?starter.create(location,roots()):inspected??inspectLocalProject(location)
        const allocation=prepareLocalProject(source,seconds,repairs,false,skills,install,browser,Boolean(starter))
        store.register(allocation.source,allocation.id)
        return projectView(allocation.id)
      })
      return json(res,{id,location,kind,stack:inspected?.stack??['JavaScript','Node.js'],seconds,repairs,skills,gates,
        provisioning:install?inspected?.provisioning:null,browser,checks:inspected?.packageBrowser?.checks,
        files:inspected?.files.map(file=>file.path)??['package.json','src/index.js','test/smoke.test.js'],
        writeDirectories:inspected?.writeDirectories??['src']})
    }
    const parts=name.match(/^\/api\/projects\/([a-z0-9_-]+)(?:\/(.*))?$/)
    assert(parts,'NOT_FOUND','Unknown local operator route.')
    const [,projectId,action='']=parts
    store.lookup(projectId)
    if(!action && method==='GET') return json(res,projectView(projectId))
    if(action==='conversations' && method==='GET') {store.lookup(projectId); return json(res,history.list(projectId))}
    if(action==='conversations' && method==='POST') {
      store.lookup(projectId)
      const body=await input(req,['title'])
      return json(res,history.create(projectId,text(body.title,100)))
    }
    const conversation=action.match(/^conversations\/([a-f0-9-]{36})(?:\/(attachment|task|title))?$/)
    if(conversation) {
      const [,id,mode]=conversation
      if(method==='GET' && !mode) return json(res,history.read(projectId,id))
      if(method==='POST' && mode==='title') {
        const body=await input(req,['title'])
        return json(res,history.rename(projectId,id,text(body.title,100)))
      }
      if(method==='POST' && mode==='attachment') {
        const body=await input(req,['name','base64'])
        const filename=text(body.name,120)
        assert(!/[\/\\\u0000-\u001f]/.test(filename) && typeof body.base64==='string' &&
          /^[a-zA-Z0-9+/]+={0,2}$/.test(body.base64),
        'ATTACHMENT_TYPE','Invalid attachment input.')
        return json(res,history.attach(projectId,id,filename,Buffer.from(body.base64,'base64')))
      }
      if(method==='POST' && mode==='task') {
        const body=await input(req,['request','verifyOnly','acknowledgeAttachments'])
        const draft=history.read(projectId,id)
        assert(!draft.attachments.length || body.acknowledgeAttachments===true,
          'ATTACHMENT_REVIEW','Confirm that stored files will be excluded from this development request.')
        const verifyOnly=body.verifyOnly===true
        const request=verifyOnly?'Run approved non-model verification only.':text(body.request,6000)
        const project=approvedProject(projectId)
        assert(project.contract.verification?.version===3,'LOCAL_SCOPE','Use an approved local development project.')
        const plan=executionConfiguration(project.root,project.contract)
        const authHome=cliProvider.executionHome()
        const authId=directoryIdentity(authHome)
        const taskId='task-'+randomUUID()
        const approval=proposal((_approved,option)=>{
          assert(option==='run' || option==='queue','INVALID_INPUT','Choose queue or run.')
          assert(!operation,'SCHEDULER_BUSY','Wait for the current local operation.')
          const fresh=approvedProject(projectId)
          const verified=executionConfiguration(fresh.root,fresh.contract)
          const attachments=history.read(projectId,id).attachments
          assert(fresh.validation.hash===project.validation.hash && verified.revision===plan.revision &&
            verified.contentsHash===plan.contentsHash && authHome===cliProvider.executionHome() &&
            authId===directoryIdentity(authHome) && JSON.stringify(attachments)===JSON.stringify(draft.attachments),
          'APPROVAL_CHANGED','Approved workspace, credentials or attachments changed.')
          history.request(projectId,id,taskId,request)
          const options={id:taskId,request,authHome,mode:'controlled-native' as const,owner:'local web operator',
            approvedContractHash:project.validation.hash!,costReviewed:true,requireSpecialist:false,
            approvedContentsHash:plan.contentsHash,approvedAuthIdentity:authId,
            ...(verifyOnly?{verificationOnly:true}:{})}
          enqueueBackground(taskId,async signal=>{
            const queued=await enqueueWithPackagePreflight(()=>{store.enqueueTask(projectId,options)},async()=>{
              const preflight='preflight-'+randomUUID()
              store.enqueueTask(projectId,{...options,id:preflight,request:'Run approved non-model verification only.',verificationOnly:true})
              await runScheduler(store,1,signal,preflight)
              return {passed:['succeeded','awaiting_review'].includes(store.task(preflight).state),result:preflight}
            },verifyOnly,signal)
            if(!queued.developmentQueued) {
              history.report(taskId,'blocked',signal.aborted?'CANCELLED':'PACKAGE_PREFLIGHT')
              return
            }
            history.report(taskId,'queued')
            if(option==='run' && !signal.aborted) await runScheduler(store,1,signal,taskId)
          })
          return {taskId}
        })
        return json(res,{id:approval,request,verifyOnly,contractHash:project.validation.hash,
          workspace:project.contract.execution.cwd,writeDirectories:project.contract.verification.write_directories,
          revision:plan.revision,limits:project.contract.limits,gates:project.contract.quality.gates,
          attachmentsExcluded:draft.attachments.length, delegation:project.contract.expertise.delegation.mode,
          skills:project.contract.expertise.skills.map((skill:{id:string})=>skill.id)})
      }
    }
    const taskAction=action.match(/^tasks\/([a-z0-9_-]+)(?:\/(review|effects|resume|run|cancel|preview|file|screen\/\d+\/\d+))?$/)
    assert(taskAction,'NOT_FOUND','Unknown project action.')
    const [,id,mode]=taskAction
    const task=store.task(id)
    assert(task.projectId===projectId,'PROJECT_SCOPE','Task belongs to a different project.')
    if(!mode && method==='GET') return json(res,delivery(projectId,id))
    if(mode?.startsWith('screen/') && method==='GET') {
      const [,gate,shot]=mode.split('/')
      const report=deliveryReport(store,id)
      const item=report.gates[Number(gate)]?.screenshots[Number(shot)]
      assert(item?.path && report.evidenceRoot && contains(report.evidenceRoot,item.path),'ARTIFACT_NOT_FOUND','Screenshot unavailable.')
      const bytes=artifactBytes(path.dirname(item.path),path.basename(item.path))
      assert(digest(bytes)===item.sha256 && bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a',
        'ARTIFACT_CHANGED','Screenshot evidence changed.')
      return res.writeHead(200,{'Content-Type':'image/png'}).end(bytes)
    }
    assert(method==='POST','NOT_FOUND','Unknown task action.')
    if(mode==='run') {
      const body=await input(req,['revision','contractHash','approved'])
      assert(body.approved===true && task.revision===body.revision && task.queueApproval &&
        body.contractHash===task.queueApproval.contractHash && approvedProject(projectId).validation.hash===body.contractHash &&
        ['queued','ready'].includes(task.state) && !task.claim && !task.runs.length,
      'REVISION_CONFLICT','Select an approved, current queue entry.')
      enqueueBackground(id,signal=>runScheduler(store,1,signal,id))
      return json(res,{accepted:true})
    }
    if(mode==='file') {
      const body=await input(req,['path'])
      const relative=text(body.path,250)
      const report=deliveryReport(store,id)
      const e=task.runs.at(-1)?.execution
      const change=report.changedFiles.find((item:{path:string})=>item.path===relative)
      assert(report.workspace && e && !task.claim && applicationPath(relative) && change,
        'ARTIFACT_NOT_FOUND','Changed file is unavailable.')
      const current=manifest(report.workspace)
      assert(digest(JSON.stringify(current))===(e.result?.verification as {contentsHash?:string})?.contentsHash,
        'ARTIFACT_CHANGED','Worktree changed since verification.')
      if(change.operation==='delete') return json(res,{...change,text:null})
      const file=path.join(report.workspace,relative)
      assert(canonical(file)===file,'ARTIFACT_CHANGED','Changed file path was redirected.')
      const bytes=artifactBytes(path.dirname(file),path.basename(file))
      assert(bytes.length<=64*1024 && !bytes.includes(0) && digest(bytes)===current[relative],
        'ARTIFACT_CHANGED','A small verified text file is required.')
      return json(res,{...change,text:bytes.toString('utf8')})
    }
    const body=await input(req,['runId','executionId','revision','contractHash','approved','decision','reason'])
    assert(body.approved===true,'APPROVAL_REQUIRED','Confirm this task action.')
    const key=identity(projectId,id,body)
    if(mode==='review') {
      assert(body.decision==='approve' || body.decision==='reject','REVIEW_REQUIRED','Choose a delivery decision.')
      store.reviewManagedTask(id,{...key,reviewer:'local web operator',decision:body.decision,reason:text(body.reason,1000)})
    } else if(mode==='effects') {
      store.reconcileExecution(id,key.revision,true,text(body.reason,1000))
    } else if(mode==='resume') {
      enqueueBackground(id,signal=>store.resumeManagedQuality(id,key,signal))
    } else if(mode==='cancel') {
      assert(task.claim && operation?.id===id,'CANCELLATION_UNAVAILABLE','Use the controller that owns this run.')
      operation.abort.abort()
    } else if(mode==='preview') {
      assert(previews.size<4,'PREVIEW_LIMIT','Wait for an existing preview to close.')
      const exported=retainedStaticExport(store,id)
      const site=await serveBrowserAssets(exported.root,exported.assets)
      const entry:Entry={dispose:site.close,timer:setTimeout(()=>{site.close();previews.delete(entry)},120_000)}
      previews.add(entry)
      return json(res,{url:site.origin+exported.route})
    } else throw new FactoryError('NOT_FOUND','Unknown task operation.')
    return json(res,delivery(projectId,id))
  }

  const server=createServer({requestTimeout:15000,headersTimeout:8000,maxHeaderSize:8192},(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'")
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    route(req,res).catch(error=>{
      if(res.headersSent || res.destroyed) return res.end()
      const code=failure(error)
      const status=['LOCAL_ORIGIN','CSRF','PROJECT_SCOPE'].includes(code)?403:code==='SESSION_REQUIRED'?401:
        code==='NOT_FOUND'?404:code==='REVISION_CONFLICT'?409:code==='CONTROLLER_ERROR'?500:400
      const safe=['INVALID_INPUT','LOCAL_SCOPE','PACKAGE_APPROVAL','EXECUTION_BUDGET','BROWSER_APPROVAL','REVISION_CONFLICT',
        'ATTACHMENT_TYPE','ATTACHMENT_LIMIT','ATTACHMENT_REVIEW','APPROVAL_CHANGED','APPROVAL_EXPIRED','CANCELLATION_UNAVAILABLE']
      json(res,{error:code,message:safe.includes(code)?error.message:undefined},status)
    })
  })
  server.on('upgrade',(_req,socket)=>socket.destroy())
  server.on('connect',(_req,socket)=>socket.destroy())
  await new Promise<void>((resolve,reject)=>{server.once('error',reject); server.listen(0,'127.0.0.1',resolve)})
  const listening=server.address()
  assert(listening && typeof listening!=='string' && listening.address==='127.0.0.1','LOCAL_ORIGIN','Unable to bind loopback.')
  origin='http://127.0.0.1:'+listening.port
  const polling=setInterval(publish,950)
  const heartbeat=setInterval(()=>{for(const stream of streams) stream.write(': heartbeat\n\n')},15000)
  return {origin,url:origin+'/#'+bootstrap,async close(){
    shutdown.abort()
    clearInterval(polling); clearInterval(heartbeat)
    operation?.abort.abort()
    for(const entry of previews) {clearTimeout(entry.timer);entry.dispose()}
    endStreams()
    await Promise.all([operation?.promise,new Promise<void>(resolve=>{server.close(()=>resolve());server.closeAllConnections()})])
  }}
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const dist=fileURLToPath(new URL('../web/dist',import.meta.url))
  assets(dist)
  const store=new FactoryStore(controllerDb)
  try {
    const web=await startWeb(store,dist)
    process.stdout.write('Open this one-time local link within five minutes:\n'+web.url+'\n')
    let stopping=false
    const stop=async()=>{if(stopping)return;stopping=true;await web.close();store.close()}
    process.once('SIGINT',stop)
    process.once('SIGTERM',stop)
  } catch(error) {store.close();throw error}
}
