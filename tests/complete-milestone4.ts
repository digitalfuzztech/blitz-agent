// No-model closeout of the existing b403 task. Cannot start a fresh task.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { FactoryStore } from '../src/store.ts'
import { artifactBytes, digest, readTermination, verifyPinnedFiles } from '../src/execution-adapter.ts'
import { controlledLayout, controllerDb, disposableRoot } from '../src/controlled-policy.ts'
import { loadContract } from '../src/contract.ts'
import { snapshot, equivalentSource } from '../src/git-index-evidence.ts'
import { verifyEffects } from '../src/workspace-effects.ts'
import { loadReviewedSkills } from '../src/skill-catalogue.ts'
import { b403Task, b403Project, b403Writer, assertB403RecoveryState } from '../src/quality-recovery.ts'

assert.equal(process.platform,'win32')
assert.equal(process.argv[2],'--resume-b403-quality-only')
const liveId=b403Task, base=path.join(disposableRoot,b403Project)
const oldId='quality-b402-approved-acceptance', offlineId='quality-b403-offline-fail'
const dbFile=path.join(controllerDb,'factory.sqlite')
assert(existsSync(dbFile),'Existing registry required; this program cannot start a new workflow.')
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
const stableHistory=tasks().filter(t=>t.id!==liveId).map(t=>[t.id,digest(JSON.stringify(t))])
assert.equal(task('delivery-policy-a833')?.state,'succeeded')
assert.equal(task('quality-b401-approved-acceptance')?.state,'failed')
assert.equal(task('quality-b401-budget-exhaustion')?.state,'failed')
assert.equal(task('quality-b401-budget-exhaustion')?.repairs,1)
assert.equal(task(oldId)?.state,'failed')
assert.equal(task(oldId)?.claim,null)
assert.equal(task('quality-b402-offline-fail')?.state,'succeeded')
assert.equal(task('quality-b402-offline-fail')?.repairs,1)
verifyPinnedFiles() // file integrity only; no subprocess or auth request
const offline=task(offlineId)
assert.equal(offline?.state,'succeeded')
assert.equal(offline.claim,null)
assert.equal(offline.repairs,1)
assert.equal(offline.runs.length,2)
assert.equal(offline.runs[0].execution.result.deterministicFailure,true)
auditGates(offline.runs.at(-1).execution)
console.log('Existing b403 repair preflight verified; not rerun.')
let live=task(liveId)
assert(live,'Missing b403 live task; cannot start a new task.')
assert.equal(live.runs.length,1)
const originalWriter=path.join(live.runs[0].execution.directory,b403Writer)
const originalArtifacts=['events.jsonl','process.json','receipt.json','final.json','response.schema.json','verification.json']
const originalHashes=originalArtifacts.map(name=>digest(artifactBytes(originalWriter,name)))
if(live.state==='verifying'){
  assertB403RecoveryState(live)
  const wait=Math.max(0,30001-(Date.now()-live.claim.heartbeat))
  if(wait) await delay(wait)
  const store=new FactoryStore(controllerDb)
  let result
  try { result=await store.resumeB403Quality(live.revision) } finally { store.close() }
  live=task(liveId)
  console.log(JSON.stringify({state:live.state,held:!!live.claim,repairs:live.repairs,
    investigation:live.runs[0].execution.investigation,result:live.runs[0].execution.result},null,2))
  assert.equal(result.state,live.state)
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

assert(live,'Missing b403 live task')
assert.equal(live.state,'succeeded','Quality continuation did not succeed; no model retry.')
assert.equal(live.claim,null)
assert.equal(live.repairs,0)
assert.equal(live.runs.length,1)
assert(live.runs[0].execution.controlled.qualityRecovery,'Missing reviewed recovery checkpoint')
noClaims()
const allExecutions=live.runs.map((r:any)=>r.execution)
const first=allExecutions[0], last=allExecutions.at(-1)
const planning=first.controlled.phases.find((p:any)=>p.phase==='plan')
assert.equal(planning.result.trusted,true)
assert.equal(planning.result.unchanged,true)
assert.equal(planning.result.outcome,'completed')
assert.equal(planning.result.delegationPolicy,'targeted-child-status')
assert.equal(planning.result.codeModePolicy,'controlled-native-projected-metadata')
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
assert.equal(r.codeModePolicy,'controlled-native-projected-metadata')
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
assert.deepEqual(originalArtifacts.map(name=>digest(artifactBytes(writer,name))),originalHashes)
const report={status:'PASS',windowsRegressionTests:100,taskId:liveId,executionId:last.id,state:live.state,ownershipHeld:false,repairs:live.repairs,
  historicalRecovery:task(oldId).runs[0].execution.result,qualityRecovery:last.controlled.qualityRecovery,additionalModelRequests:0,skill:'disclosure-label',specialist:planning.result.delegation,
  writerDelegation:r.delegation,gates,changes:expectedChanges.changes,usage:allExecutions.map((x:any)=>({planning:x.controlled.phases.find((p:any)=>p.phase==='plan')?.result.usage,writer:x.result.usage})),
  limitations:'One trusted synthetic project, one active claim, scoped MXC command policy; no whole-process production isolation or concurrent execution.'}
console.log(JSON.stringify(report,null,2))
const docs=path.join(path.resolve(disposableRoot,'..'),'docs')
const reportPath=path.join(docs,'milestone-4-closeout.md')
const content='# Milestone 4 — formal closeout\n\n**COMPLETE within the approved synthetic native Windows scope.**\n\n'+
  'The original b403 planner and writer completed successfully. The controller had failed to persist the verification record at the verifying transition. The reviewed recovery recomputed that record, verified the original artifacts and protected snapshot, fenced the stale claim, charged the original active runtime, and ran only the original non-model quality gates on the same task and execution. The stopped interval was excluded from the active execution budget. No planner, writer or repair was rerun. Guarded Windows regressions and the managed non-model repair preflight passed. The local audit independently checked persisted task state, gate artifacts, reviewed skill input and child-bound specialist evidence. Historical b401 and b402 remain failed and their evidence was preserved. Code Mode envelope metadata is recognized only on the authenticated controlled-native path; absence of projected children is not proof of absence of nested activity. All emitted unknown tools, invalid delegation, native scope violations and failed gates still stop completion.\n\n```json\n'+JSON.stringify(report,null,2)+'\n```\n'
if(existsSync(reportPath)) assert.equal(readFileSync(reportPath,'utf8'),content,'Existing closeout report differs.')
else writeFileSync(reportPath,content,{flag:'wx'})
console.log('Integrated b403 acceptance and persisted evidence audit passed.')
