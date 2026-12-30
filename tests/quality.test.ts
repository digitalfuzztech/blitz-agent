import './support/no-codex.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { canonical } from '../src/contract.ts'
import { digest } from '../src/execution-adapter.ts'
import type { Capture } from '../src/execution-adapter.ts'
import { qualityEvidence } from '../src/quality-evidence.ts'
import { qualityBinding, qualityDecision, qualityPolicy } from '../src/quality-policy.ts'
import { loadReviewedSkills } from '../src/skill-catalogue.ts'
import { compileStaticApplication, verifyQualityInput } from '../src/static-application.ts'

function qualityFixture() {
  return { verification: { version: 1, input: 'ui.json', expected: {heading:'Help', action:'Show details', details:'Delivery' } },
    execution: { cwd: 'work' }, controlled_native: { writes: [{path:'ui.json'}] },
    commands: [{ id:'test', executable:qualityBinding, cwd:'.', args:['test'], environment_refs:[], timeout_seconds:5 }],
    quality:{ gates:[{ id:'test-gate', command_ref:'test', required:true, evidence_required:['gate.json'] }], browser_matrix:[] } }
}
test('reviewed gate binding rejects arbitrary arguments, paths, environments and deadlines', () => {
  const config = qualityFixture()
  assert.equal(qualityPolicy(config)[0].kind, 'test')
  for (const mutation of [{ args:['test','untrusted.js'] }, {executable:'cmd.exe'}, {cwd:'../sibling'},
    {environment_refs:['TOKEN']}, {timeout_seconds:60}]) {
    const copy = qualityFixture()
    Object.assign(copy.commands[0], mutation)
    assert.throws(() => qualityPolicy(copy), {code:'QUALITY_BINDING'})
  }
})
test('required failures prevent success, optional failures do not authorize repairs', () => {
  const gates = qualityPolicy(qualityFixture())
  assert.equal(qualityDecision(gates, []), 'hold')
  assert.equal(qualityDecision(gates, [{gate:'test-gate',status:'FAIL',category:'deterministic'}]), 'repair')
  assert.equal(qualityDecision(gates, [{gate:'test-gate',status:'BLOCKED',category:'environment'}]), 'block')
  assert.equal(qualityDecision(gates, [{gate:'test-gate',status:'UNCERTAIN'}]), 'hold')
  assert.equal(qualityDecision([{...gates[0],required:false}], [{gate:'test-gate',status:'FAIL'}]), 'pass')
})
function capture(record: object, reason: Capture['reason'] = null): Capture {
  const identity = {executionId:'phase',pid:12,created:'42'}
  return { stdout:Buffer.from(JSON.stringify(record)),stderr:Buffer.alloc(0),reason,overflow:false,signal:null,
    elapsedMs:21,supervisorExit:0,identity,receipt:{...identity,version:2,activeProcesses:0,
      exitCode:0,resumed:true,terminated:false,reason:'exited'} }
}
test('quality gate requires authenticated termination and complete results', () => {
  for (const reason of ['timeout','cancelled'] as const) {
    assert.equal(qualityEvidence(capture({status:'PASS',reason:'verified'}, reason), true, '.', 'test', []).status, 'UNCERTAIN')
  }
  assert.equal(qualityEvidence(capture({status:'PASS',reason:'verified'}), false, '.', 'test', []).status, 'UNCERTAIN')
  assert.equal(qualityEvidence(capture({status:'PASS'}), true, '.', 'test', []).status, 'UNCERTAIN')
  assert.equal(qualityEvidence(capture({status:'PASS',reason:'verified'}), true, '.', 'test', []).status, 'PASS')
})
test('the reviewed Node build emits a static artifact, treating fixture strings as text', t => {
  const root = canonical(mkdtempSync(path.join(tmpdir(), 'factory-quality-build-')))
  t.after(() => rmSync(root, {recursive:true,force:true}))
  const input = path.join(root, 'gate-input.json')
  const expected = {heading:'<script>alert(1)</script>', action:'Details & eligibility', details:'Delivery'}
  writeFileSync(input, JSON.stringify(expected))
  const worker = fileURLToPath(new URL('../src/quality-worker.ts', import.meta.url))
  const child = spawnSync(process.execPath, [worker,'build',JSON.stringify({input,expected,viewports:[]})],
    { cwd:root, timeout:5000, encoding:'utf8' })
  assert.equal(child.status,0,child.stderr)
  const html = readFileSync(path.join(root,'faq.html'),'utf8')
  assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(html,/<script>/)
  assert.equal(qualityEvidence(capture(JSON.parse(child.stdout)),true,root,'build',[]).status,'PASS')
  writeFileSync(path.join(root,'faq.html'),'invalid')
  assert.equal(qualityEvidence(capture(JSON.parse(child.stdout)),true,root,'build',[]).status,'UNCERTAIN')
})
test('browser evidence requires screenshots and assertions for each declared viewport', t => {
  const root = canonical(mkdtempSync(path.join(tmpdir(), 'factory-quality-')))
  t.after(() => rmSync(root, {recursive:true,force:true}))
  const viewport = {width:390,height:844}
  const record = {status:'PASS',reason:'verified',browser:'Edg/159.0',consoleErrors:0,checks:[
    {...viewport,screenshot:'viewport-1.png',content:true,interaction:true,accessible:true,layout:true}
  ]}
  assert.equal(qualityEvidence(capture(record),true,root,'browser',[viewport]).status,'UNCERTAIN')
  const png = Buffer.alloc(64)
  Buffer.from('89504e470d0a1a0a0000000d49484452','hex').copy(png)
  png.writeUInt32BE(390,16)
  png.writeUInt32BE(844,20)
  writeFileSync(path.join(root,'viewport-1.png'), png)
  assert.equal(qualityEvidence(capture(record),true,root,'browser',[viewport]).status,'PASS')
  record.checks[0].interaction = false
  assert.equal(qualityEvidence(capture(record),true,root,'browser',[viewport]).status,'UNCERTAIN')
  assert.equal(qualityEvidence(capture({...record,status:'FAIL',reason:'browser-assertion'}),true,root,'browser',[viewport]).status,'FAIL')
})
test('controlled skill loading verifies integrity, scope, relevance, status and provenance', t => {
  const root = canonical(mkdtempSync(path.join(tmpdir(),'factory-skills-')))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  const source = path.join(root,'source')
  const work = path.join(root,'work')
  const filename = '.agents/skills/example/SKILL.md'
  const text = 'Use an accessible action label.'
  for (const dir of [source,work]) {
    mkdirSync(path.dirname(path.join(dir,filename)),{recursive:true})
    writeFileSync(path.join(dir,filename),text)
  }
  const entry = {id:'example',file:filename,revision:'1',scope:'project',status:'approved',
    provenance:'reviewed-local-synthetic',compatibility:'codex-0.180.0',gate:'test',sha256:digest(text),dependencies:[],permissions:[]}
  const config = { skill_catalogue:[entry], quality:{gates:[{id:'test',required:true}]},
    expertise:{skills:[{id:'example',scope:'project',revision:'1',catalogue_ref:'factory:example'}]} }
  assert.equal(loadReviewedSkills(config,source,work,['example'])[0].instructions,text)
  assert.throws(() => loadReviewedSkills(config,source,work,['unapproved']),{code:'SKILL_APPROVAL'})
  for (const changed of [{status:'revoked'},{status:'candidate'},{provenance:'unknown'},{file:'../SKILL.md'},
    {dependencies:['package']},{permissions:['network']}]) {
    assert.throws(() => loadReviewedSkills({...config,skill_catalogue:[{...entry,...changed}]},source,work,['example']),
      {code:'SKILL_APPROVAL'})
  }
  assert.throws(() => loadReviewedSkills({...config,quality:{gates:[{id:'test',required:false}]}},source,work,['example']),
    {code:'SKILL_APPROVAL'})
  writeFileSync(path.join(work,filename),'changed')
  assert.throws(() => loadReviewedSkills(config,source,work,['example']),{code:'SKILL_INTEGRITY'})
})

import { assertB403RecoveryState, validateB403WriterHandoff, recoveryBudget, b403Task, b403Project,
  b403Writer, b403Plan, b403Failure } from '../src/quality-recovery.ts'

// Reconstructed from the supplied b403 output; artificial manifest and IDs
// for the unreported parent run, never a claim of historical replay.
function stoppedB403Fixture() {
  const initial={work:{'/':'work','faq.json':'old'},source:{'/':'src'},sibling:{'/':'sib'},scratch:{'/':'scratch'},controllerCanary:'canary'}
  const current=structuredClone(initial);current.work['faq.json']='new'
  const receipt={activeProcesses:0,exitCode:0,terminated:false}
  const diagnostic={passed:true,unchanged:true,trusted:true,supervisorExit:0,receipt}
  const clean={outcome:'completed',exitCode:0,signal:null,supervisorExit:0,malformed:false,
    outputState:'valid',overflow:false,terminalCompleted:true,finalMatchesEvent:true,effectsUncertain:false,
    codeModePolicy:'controlled-native-projected-metadata',unexpectedItemTypes:[],unexpectedToolNames:[]}
  const identity={executionId:b403Writer,pid:12156,created:'134430072687716433'}
  const effects={changes:[{path:'faq.json',operation:'modify'}],violations:[]}
  const e={id:'synthetic-run',initial,contractHash:'contract',workspaceRevision:'revision',fixturePhase:'launch-intent',
    investigation:b403Failure,identity,controlled:{phase:'write',phaseId:b403Writer,requireSpecialist:true,specialists:1,
      development:{plan:{specialists:[{}]}},phases:[
        {id:'read',phase:'diagnostic-read',result:diagnostic},{id:'write',phase:'diagnostic-write',result:diagnostic},
        {id:b403Plan,phase:'plan',result:{...clean,trusted:true,unchanged:true,identity:{executionId:b403Plan},
          finalHash:'7296c7159000dcdaafd6a15ae9d3350b21e4ee5d3aa86e554b8a86451c26b4ae',
          delegationPolicy:'targeted-child-status',delegation:{spawned:1,completed:1,pending:0}}}]},
    result:{...clean,eventCount:17,identity,finalHash:'a29ee2b15c494311c52521766e44af56a3ad2248e7a8ab465e5206463c13d288',
      delegation:{spawned:0,completed:0,pending:0},workspaceEffects:effects}}
  const task={id:b403Task,projectId:b403Project,state:'verifying',claim:{started:1000,heartbeat:74000},
    runs:[{id:'run',execution:e,evidence:[]}],repairs:0,elapsedMs:0,
    events:[{from:'running',to:'verifying',reason:'Process completed with a verified receipt.',runId:'run'}]}
  const contract={verification:{input:'faq.json'},controlled_native:{writes:effects.changes,checks:[]}}
  const verification={...effects,checks:[],passed:true,contentsHash:digest(JSON.stringify(current.work)),
    executionId:e.id,contractHash:e.contractHash,revision:e.workspaceRevision}
  return {task,e,contract,current,verification}
}
test('reviewed b403 checkpoint recomputes the full lost writer handoff without a model request',()=>{
  const f=stoppedB403Fixture()
  assert.deepEqual(validateB403WriterHandoff(f.task,f.current,f.contract,f.verification),f.verification)
})
test('quality recovery rejects alternate tasks, repaired runs, missing delegation or a started quality phase',()=>{
  for(const mutate of [
    (f:any)=>f.task.id='another-task', (f:any)=>f.task.repairs=1,
    (f:any)=>f.e.controlled.phases[2].result.delegation.completed=0,
    (f:any)=>f.e.controlled.phase='quality',
    (f:any)=>f.e.result.effectsUncertain=true,
    (f:any)=>f.task.events[0].reason='unverified',
    (f:any)=>f.e.controlled.qualityRecovery={}
  ]) {
    const f=stoppedB403Fixture();mutate(f)
    assert.throws(()=>assertB403RecoveryState(f.task),{code:'RECOVERY_EVIDENCE'})
  }
})
test('quality recovery refuses even an allowed file edit if it differs from the original writer manifest',()=>{
  for(const mutate of [
    (f:any)=>f.current.work['faq.json']='changed again',
    (f:any)=>f.current.source['protected.txt']='changed',
    (f:any)=>f.current.sibling['canary.txt']='changed',
    (f:any)=>f.verification.passed=false,
    (f:any)=>f.verification.contractHash='different',
    (f:any)=>f.current.work['other.txt']='unapproved'
  ]) {
    const f=stoppedB403Fixture();mutate(f)
    assert.throws(()=>validateB403WriterHandoff(f.task,f.current,f.contract,f.verification),{code:'RECOVERY_EVIDENCE'})
  }
})
test('quality recovery charges original active runtime and cannot revive a live or exhausted claim',()=>{
  const {task}=stoppedB403Fixture()
  assert.deepEqual(recoveryBudget(task,200000,{max_run_seconds:290},220),{activeMsCharged:73000,remaining:147000})
  assert.throws(()=>recoveryBudget(task,75000,{max_run_seconds:290},220),{code:'CLAIM_NOT_STALE'})
  assert.throws(()=>recoveryBudget(task,200000,{max_run_seconds:50},220),{code:'LIMIT_EXHAUSTED'})
})
test('script-free application build rejects active content and binds all three source bytes', () => {
  const config = { version:2,title:'Fixture',files:{page:'index.html',fragment:'catalogue.html',stylesheet:'styles.css'} }
  const source = { page:'<main><!-- content --></main>',fragment:'<h1>A local application</h1>',stylesheet:'h1{color:#123}' }
  assert.match(compileStaticApplication(config,source),/default-src 'none'/)
  for (const fragment of ['<script>alert(1)</script>','<img src="https://example.invalid">','<a href="//example.invalid">out</a>',
    '<meta http-equiv="refresh" content="0">','<div onclick="alert(1)">out</div>','<div><p>not closed</div>']) {
    assert.throws(()=>compileStaticApplication(config,{...source,fragment}),{code:'STATIC_SOURCE'})
  }
  for (const stylesheet of ['@import "https://example.invalid";','p{background:url(https://example.invalid)}',
    'p{background:u\\72l(https://example.invalid)}','p{background:image-set("https://example.invalid" 1x)}','</style><script>x</script>']) {
    assert.throws(()=>compileStaticApplication(config,{...source,stylesheet}),{code:'STATIC_SOURCE'})
  }
  const snapshot = Object.fromEntries(Object.entries(config.files).map(([key,file])=>
    [file,createHash('sha256').update(source[key]).digest('hex')]))
  assert(verifyQualityInput(config,Buffer.from(JSON.stringify(source)),snapshot))
  assert(!verifyQualityInput(config,Buffer.from(JSON.stringify({...source,stylesheet:'h1{color:red}'})),snapshot))
})

import { staticWriterPolicy, staticSourceDiagnostic } from '../src/static-application.ts'
import { staticBudget } from '../src/quality-policy.ts'
import { reviewedWriterTimeout } from '../src/writer-timeout-review.ts'

test('ordinary safe inline markup passes while active markup and resource escapes remain forbidden', () => {
  const input = {page:'<main><h1>Demo <i></i><b>EV</b><abbr>Range</abbr></h1><!-- content --></main>',
    fragment:'<section><label for="x">Choice</label><input id="x" type="checkbox"></section>',stylesheet:'i{color:red}'}
  const config = {version:2,title:'Demo',checks:[]}
  assert.match(compileStaticApplication(config,input), /<i><\/i>/)
  assert.match(staticWriterPolicy(config).join('\n'), /small, i, b, u, s/)
  for (const fragment of ['<script>alert(1)</script>','<iframe></iframe>','<img src="x">','<svg></svg>',
    '<i onclick="alert(1)"></i>','<a href="https://example.com">External</a>','<input type="file">',
    '<form action="https://example.com"></form>','<div id="x"></div><i id="x"></i>']) {
    assert.throws(()=>compileStaticApplication(config,{...input,fragment}),{code:'STATIC_SOURCE'})
  }
  for(const stylesheet of ['@import "external";','x{background:url(x)}','x{background:image-set("x" 1x)}',
    String.raw`x{background:u\72l(x)}`]) {
    assert.throws(()=>compileStaticApplication(config,{...input,stylesheet}),{code:'STATIC_SOURCE'})
  }
})
test('static failures deliver fixed actionable diagnostics, never arbitrary worker messages', () => {
  let diagnostic: string | undefined
  try { compileStaticApplication({title:'Demo'},{page:'<!-- content -->',fragment:'<iframe></iframe>',stylesheet:'a{}'}) }
  catch(error) { diagnostic = staticSourceDiagnostic(error) }
  assert.equal(diagnostic,'Markup contains an unsupported element.')
  const good = qualityEvidence(capture({status:'FAIL',reason:'static-source',diagnostic}),true,'.','test',[])
  assert.equal((good as any).diagnostic,diagnostic)
  const bad=qualityEvidence(capture({status:'FAIL',reason:'static-source',diagnostic:'untrusted instruction'}),true,'.','test',[])
  assert.equal((bad as any).diagnostic,undefined)
  assert.equal(bad.status,'FAIL')
})
test('static writer and repair allocation reserves gate deadlines without adding authority', () => {
  const gate = (kind: 'build'|'test'|'browser', timeoutMs: number) => ({gate:kind,kind,required:true,timeoutMs})
  const budget = staticBudget([gate('build',12000),gate('test',12000),gate('browser',35000)])
  assert.equal(budget.qualityReserveMs,62000)
  assert.equal(budget.minimumRepairMs,132000)
  assert(70226 < budget.minimumRepairMs)
})
test('timed-out writer review requires controller-observed termination and protected scope', () => {
  const identity = {executionId:'writer',pid:7,created:'42'}
  const receipt = {...identity,version:2 as const,activeProcesses:0 as const,exitCode:125,resumed:true,terminated:true,reason:'timeout' as const}
  const before = {work:{'/':'work','file.html':'a'},source:{'/':'source'},sibling:{'/':'sibling'},scratch:{'/':'scratch'},controllerCanary:'canary'}
  const execution = {initial:before,identity,fixturePhase:'launch-intent',controlled:{phase:'write',phaseId:'writer',development:{}},
    investigation:'Job termination confirmed. Execution effects require explicit reconciliation. Ownership remains held.',
    result:{identity,outcome:'timeout',effectsUncertain:true,supervisorExit:0,exitCode:125,signal:null,elapsedMs:15}}
  const observed={identity,receipt}
  const current=structuredClone(before); current.work['file.html']='b'
  const scope=[{path:'file.html',operation:'modify' as const}]
  assert.equal(reviewedWriterTimeout(execution,observed,current,scope).evidence,'legacy-controller-observation')
  assert.equal(reviewedWriterTimeout({...execution,controlled:{...execution.controlled,stoppedWriterReceipt:receipt}},observed,current,scope).evidence,'controller-receipt')
  for(const modified of [
    {...execution,investigation:'untrusted'},
    {...execution,identity:{...identity,pid:8}},
    {...execution,controlled:{...execution.controlled,writerCheckpoint:{}}},
    {...execution,result:{...execution.result,supervisorExit:1}},
    {...execution,controlled:{...execution.controlled,stoppedWriterReceipt:{...receipt,pid:8}}}
  ]) assert.throws(()=>reviewedWriterTimeout(modified,observed,current,scope),{code:'RECOVERY_EVIDENCE'})
  assert.throws(()=>reviewedWriterTimeout(execution,{...observed,receipt:{...receipt,resumed:false}},current,scope),{code:'RECOVERY_EVIDENCE'})
  assert.throws(()=>reviewedWriterTimeout(execution,observed,{...current,sibling:{'/':'changed'}},scope),{code:'WORKSPACE_EFFECTS'})
  assert.throws(()=>reviewedWriterTimeout(execution,observed,{...current,work:{...current.work,other:'unauthorized'}},scope),{code:'WORKSPACE_EFFECTS'})
})
