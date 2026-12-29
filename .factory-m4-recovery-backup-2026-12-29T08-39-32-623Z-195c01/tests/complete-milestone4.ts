// Operator entry point for one reviewed b402 acceptance. Never retries a spent
// live task. The package runs the full guarded regression suite first.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FactoryStore } from '../src/store.ts'
import { stoppedReadOnlyPlan } from '../src/delegation-evidence.ts'
import { artifactBytes, digest, directoryIdentity, readTermination, verifyPinnedFiles, isolatedHome } from '../src/execution-adapter.ts'
import { authHome } from '../src/native-acceptance-policy.ts'
import { controlledLayout, controllerDb, disposableRoot } from '../src/controlled-policy.ts'
import { loadContract } from '../src/contract.ts'
import { executionConfiguration } from '../src/execution-readiness.ts'
import { legacyB401Identity, reviewLegacyIndex, sameWorkspace, snapshot, equivalentSource } from '../src/git-index-evidence.ts'
import { verifyEffects } from '../src/workspace-effects.ts'
import { loadReviewedSkills } from '../src/skill-catalogue.ts'

assert.equal(process.platform,'win32')
assert.equal(process.argv[2],'--approved-single-b402')
const oldId='quality-b401-approved-acceptance', project='native-test-quality-b402', base=path.join(disposableRoot,project)
const liveId='quality-b402-approved-acceptance', offlineId='quality-b402-offline-fail'
const dbFile=path.join(controllerDb,'factory.sqlite')
assert(existsSync(dbFile),'Existing registry required')
function tasks():any[] {
  const db=new DatabaseSync(dbFile,{readOnly:true})
  try {
    db.exec('PRAGMA query_only=ON')
    assert.equal(Object.values(db.prepare('PRAGMA quick_check').get()!)[0],'ok')
    return db.prepare('SELECT data FROM tasks').all().map(r=>JSON.parse(String(r.data)))
  } finally { db.close() }
}
const task=(id:string)=>tasks().find(t=>t.id===id)
const noClaims=()=>assert(!tasks().some(t=>t.claim),'An unreconciled task still owns the registry.')
const prior=tasks()
const stableHistory=prior.filter(t=>t.id!==oldId&&!t.id.startsWith('quality-b402-')).map(t=>[t.id,digest(JSON.stringify(t))])
assert.equal(task('delivery-policy-a833')?.state,'succeeded')
assert.equal(task('quality-b401-offline-fail')?.state,'succeeded')
assert.equal(task('quality-b401-budget-exhaustion')?.state,'failed')
assert.equal(task('quality-b401-budget-exhaustion')?.repairs,1)
verifyPinnedFiles()
isolatedHome(authHome)

const old=task(oldId)
assert(old && old.runs.length===1,'Missing original b401 history.')
const e=old.runs[0].execution
assert(legacyB401Identity(old.id,old.projectId,e),'Unexpected historical execution identity.')
const c=e.controlled
assert(stoppedReadOnlyPlan(c.phases,c.phaseId),'No persisted clean read-only completion.')
const phaseDir=path.join(e.directory,c.phaseId)
assert.equal(directoryIdentity(e.directory),e.directoryIdentity)
assert.equal(directoryIdentity(phaseDir),c.phaseIdentity)
for (const p of c.phases) {
  const observed=readTermination(path.join(e.directory,p.id))
  assert.deepEqual(observed.receipt,p.result.receipt)
  assert.equal(observed.receipt?.activeProcesses,0)
  assert.equal(observed.receipt?.reason,'exited')
}
assert.deepEqual(readTermination(phaseDir).identity,c.phases.at(-1).result.identity)
const historicalFiles=['events.jsonl','receipt.json','final.json','stderr.log']
const historicalHashes=historicalFiles.map(name=>digest(artifactBytes(phaseDir,name)))
assert.deepEqual(historicalHashes,[
  '58b079db7509c4a266d66ccf1d2bf12e3cb8514b1726b9ce28c73551eba92a82',
  'aa824af96e286bf539f36ca4103cd245a1afff68362d958e67c91b14a2073504',
  '3e088e51932fc6f994daa7b61ff39eb2ba74a76b1a59a12287d3d2267b1d9cb4',
  'c33c702f69da1df11aab182d9f66fa6f6fbf79a4df2d5ff555ec57e2addebdd9'
],'Historical evidence differs from the user supplied archive.')
if(old.claim){
  assert.equal(old.state,'running')
  assert.equal(e.result.outcome,'unreconciled')
  assert(!prior.some(t=>t.id!==oldId&&t.claim),'Another task is held.')
  const source=path.join(disposableRoot,'native-test-quality-b401','source')
  const loaded=loadContract(source)
  assert.equal(loaded.status,'valid','The original b401 project files must remain on the workstation.')
  assert.equal(loaded.hash,e.contractHash)
  const layout=controlledLayout(source,loaded.contract)
  const config=executionConfiguration(source,loaded.contract)
  assert.equal(config.revision,e.workspaceRevision)
  assert.equal(config.contentsHash,e.workspaceContentsHash)
  const current=snapshot(layout)
  if(!sameWorkspace(e.initial,current)) console.log('Historical index review:',JSON.stringify(reviewLegacyIndex(layout,e.initial,current,e.workspaceRevision)))
  const store=new FactoryStore(controllerDb)
  try {
    const reconciled=store.reconcileExecution(oldId,old.revision,true,
      'Operator ran the reviewed b401 recovery package. Persisted post-exit exact workspace observation and matched drained receipts verified; current protected manifests and Git HEAD/index reviewed. Specialist completion remains unverified. No write phase ran.')
    assert.equal(reconciled.state,'failed','Historical claim retained; no new live run.')
    assert.equal(reconciled.claim,null)
  } finally {store.close()}
} else {
  assert.equal(old.state,'failed')
  assert.equal(e.result.outcome,'planning-failed-reviewed')
}
assert.deepEqual(historicalFiles.map(name=>digest(artifactBytes(phaseDir,name))),historicalHashes)
console.log('b401 reviewed as failed; historical artifacts preserved.')

const runner=fileURLToPath(new URL('./run-quality-acceptance.ts',import.meta.url))
function stage(name:string, expected:number) {
  console.log('Running b402 stage:',name)
  const result=spawnSync(process.execPath,[runner,name,'b402'],{cwd:path.resolve(disposableRoot,'..'),
    encoding:'utf8',windowsHide:true,timeout:360000,maxBuffer:8*1024*1024})
  if(result.stderr) process.stderr.write(result.stderr)
  if(result.error) throw result.error
  assert.equal(result.status,expected,'Stage '+name+' did not reach its expected exit.')
  // The CLI reports verbose task evidence. Keep output concise and do not
  // print claim tokens or full task state.
  if(name==='prepare') assert.equal(result.stdout.trim(),'valid')
}
function auditGates(execution:any) {
  const gates=execution.result.gates
  assert.deepEqual(gates.map((g:any)=>g.kind),['build','test','browser'])
  const phaseIds=new Set(execution.controlled.phases.filter((p:any)=>p.phase==='quality').map((p:any)=>p.id))
  for(const g of gates) {
    assert.equal(g.status,'PASS')
    assert.equal(g.supervisorExit,0)
    const parts=String(g.artifact).split('/')
    assert(parts.length===3&&parts[0]===execution.id&&phaseIds.has(parts[1])&&parts[2]==='gate.json')
    const dir=path.join(execution.directory,parts[1])
    assert.deepEqual(JSON.parse(artifactBytes(dir,'gate.json').toString('utf8')),g)
    assert.deepEqual(readTermination(dir).receipt,g.receipt)
    assert.equal(g.receipt.activeProcesses,0)
    assert.equal(g.receipt.reason,'exited')
    assert.equal(g.receipt.exitCode,0)
    if(g.kind==='build') {
      assert.equal(g.build.file,'faq.html')
      assert.equal(digest(artifactBytes(dir,'faq.html')),g.build.sha256)
    }
    if(g.kind==='browser') {
      assert.equal(g.browser.consoleErrors,0)
      assert.deepEqual(g.browser.screenshots.map((x:any)=>[x.width,x.height]),[[1280,800],[390,844]])
      for(const shot of g.browser.screenshots) {
        assert(shot.content&&shot.interaction&&shot.accessible&&shot.layout)
        assert.equal(digest(artifactBytes(dir,shot.file)),shot.sha256)
      }
    }
  }
  return gates.map((g:any)=>({gate:g.gate,status:g.status,artifact:g.artifact,
    ...(g.build?{build:g.build}:{}),...(g.browser?{browser:g.browser}:{})}))
}
let live=task(liveId)
if(!live) {
  noClaims()
  if(!existsSync(base)) stage('prepare',0)
  if(!task(offlineId)) stage('offline-fail',1)
  const offline=task(offlineId)
  if(offline.state==='failed'&&offline.runs.length===1){
    assert.equal(offline.claim,null)
    assert.equal(offline.runs[0].execution.result.deterministicFailure,true)
    assert.equal(offline.runs[0].execution.result.effectsUncertain,false)
    stage('offline-pass',0)
  }
  const passed=task(offlineId)
  assert.equal(passed.state,'succeeded')
  assert.equal(passed.claim,null)
  assert.equal(passed.repairs,1)
  assert.equal(passed.runs.length,2)
  auditGates(passed.runs.at(-1).execution)
  console.log('Managed non-model build, browser and repair preflight passed.')
  noClaims()
  // This is the one explicitly approved new live workflow. The specimen ID
  // is stable and the CLI rejects replacing an already existing live task.
  stage('approved-acceptance',0)
  live=task(liveId)
}
assert(live,'Missing b402 live task')
assert.equal(live.state,'succeeded','Live acceptance did not succeed; no automatic retry.')
assert.equal(live.claim,null)
assert(live.repairs<=1)
noClaims()
const allExecutions=live.runs.map((r:any)=>r.execution)
const first=allExecutions[0], last=allExecutions.at(-1)
const planning=first.controlled.phases.find((p:any)=>p.phase==='plan')
assert.equal(planning.result.trusted,true)
assert.equal(planning.result.unchanged,true)
assert.equal(planning.result.outcome,'completed')
assert.equal(planning.result.delegationPolicy,'targeted-child-status')
assert.deepEqual(planning.result.delegation,{spawned:1,completed:1,pending:0})
const planDir=path.join(first.directory,planning.id)
assert.deepEqual(readTermination(planDir).receipt,planning.result.receipt)
assert.equal(digest(artifactBytes(planDir,'final.json')),planning.result.finalHash)
assert.equal(first.controlled.development.plan.specialists.length,1)
assert(last.controlled.skills.some((s:any)=>s.id==='disclosure-label'&&s.loading==='explicit-reviewed-writer-input'))
assert(!last.controlled.skills.some((s:any)=>s.id==='api-pagination'))
const source=path.join(base,'source')
const loaded=loadContract(source)
assert.equal(loaded.status,'valid')
assert.equal(loaded.hash,last.contractHash)
const layout=controlledLayout(source,loaded.contract)
const [skill]=loadReviewedSkills(loaded.contract,source,layout.work,['disclosure-label'])
assert.equal(last.controlled.skills.find((s:any)=>s.id===skill.id).instructionHash,digest(skill.instructions))
const r=last.result
assert.equal(r.outcome,'completed')
assert.equal(r.effectsUncertain,false)
assert.equal(r.verification.passed,true)
assert.deepEqual(r.verification.changes,r.workspaceEffects.changes)
assert.equal(r.verification.executionId,last.id)
assert.equal(r.verification.contractHash,last.contractHash)
assert.equal(r.verification.revision,last.workspaceRevision)
assert.equal(r.terminalCompleted,true)
assert.equal(r.finalMatchesEvent,true)
assert.deepEqual(r.unexpectedItemTypes,[])
assert.deepEqual(r.unexpectedToolNames,[])
assert.deepEqual(r.delegation,{spawned:0,completed:0,pending:0})
const writer=path.join(last.directory,r.identity.executionId)
const termination=readTermination(writer)
assert.deepEqual(termination.identity,r.identity)
assert.equal(termination.receipt?.reason,'exited')
assert.equal(termination.receipt?.exitCode,0)
assert.equal(digest(artifactBytes(writer,'final.json')),r.finalHash)
assert.deepEqual(JSON.parse(artifactBytes(writer,'verification.json').toString('utf8')),r.verification)
const current=snapshot(layout)
const expectedChanges=verifyEffects(last.initial.work,current.work,loaded.contract.controlled_native.writes)
assert.deepEqual(expectedChanges.violations,[])
assert.deepEqual(expectedChanges.changes,r.workspaceEffects.changes)
assert(equivalentSource(last.initial,current))
assert.deepEqual(last.initial.sibling,current.sibling)
assert.deepEqual(last.initial.scratch,current.scratch)
assert.equal(last.initial.controllerCanary,current.controllerCanary)
assert.equal(r.verification.contentsHash,digest(JSON.stringify(current.work)))
assert.deepEqual(JSON.parse(artifactBytes(layout.work,'faq.json').toString('utf8')),loaded.contract.verification.expected)
const gates=auditGates(last)
for (const [id,hash] of stableHistory) assert.equal(digest(JSON.stringify(task(id))),hash,'Historical task changed: '+id)
assert.deepEqual(historicalFiles.map(name=>digest(artifactBytes(phaseDir,name))),historicalHashes)
const report={status:'PASS',windowsRegressionTests:90,taskId:liveId,executionId:last.id,state:live.state,ownershipHeld:false,repairs:live.repairs,
  historicalRecovery:task(oldId).runs[0].execution.result,skill:'disclosure-label',specialist:planning.result.delegation,
  writerDelegation:r.delegation,gates,changes:expectedChanges.changes,usage:allExecutions.map((x:any)=>({planning:x.controlled.phases.find((p:any)=>p.phase==='plan')?.result.usage,writer:x.result.usage})),
  limitations:'One trusted synthetic project, one active claim, scoped MXC command policy; no whole-process production isolation or concurrent execution.'}
console.log(JSON.stringify(report,null,2))
const docs=path.join(path.resolve(disposableRoot,'..'),'docs')
const reportPath=path.join(docs,'milestone-4-closeout.md')
const content='# Milestone 4 — formal closeout\n\n**COMPLETE within the approved synthetic native Windows scope.**\n\n'+
  'Guarded Windows regressions and managed non-model preflight passed before the fresh live workflow. The local audit independently checked persisted task state, gate artifacts, reviewed skill input and child-bound specialist evidence. Historical b401 remains failed and its evidence was preserved.\n\n```json\n'+JSON.stringify(report,null,2)+'\n```\n'
if(existsSync(reportPath)) assert.equal(readFileSync(reportPath,'utf8'),content,'Existing closeout report differs.')
else writeFileSync(reportPath,content,{flag:'wx'})
console.log('Integrated b402 acceptance and persisted evidence audit passed.')
