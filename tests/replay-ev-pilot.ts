// Read-only historical replay. This fixture never creates or resumes a
// managed task, never updates SQLite and never launches Codex.
import './support/no-codex.mjs'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { assert, canonical, contains, loadContract } from '../src/contract.ts'
import { artifactBytes, digest, directoryIdentity, readTermination } from '../src/execution-adapter.ts'
import { qualityBuild, verifyQualityInput } from '../src/static-application.ts'
import { qualityEvidence } from '../src/quality-evidence.ts'
import { qualityPolicy } from '../src/quality-policy.ts'
import { supervise } from './support/mock-supervisor.ts'
import { controlledLayout, controllerDb, disposableRoot } from '../src/controlled-policy.ts'
import { snapshot } from '../src/git-index-evidence.ts'
import { reviewedWriterTimeout } from '../src/writer-timeout-review.ts'
import { executionConfiguration } from '../src/execution-readiness.ts'
import { isDeepStrictEqual as same } from 'node:util'

const projectId = 'native-test-ev-02'
const taskId = 'pilot-01-ev-discovery-studio-normalized'
const contractHash = '2c51923c1819833b16240294356c90b84954a627c1af028cbb3f107c5c27317e'
const writerId = '8a018a4b-8e6b-4acb-8abd-1956a6d9239a'
const repairId = '70fa1e52-a040-4722-9d72-fcb55cdab697'
const dbFile = path.join(controllerDb, 'factory.sqlite')
const db = new DatabaseSync(dbFile, {readOnly:true})
let task: any, project: any
try {
  assert(db.prepare('PRAGMA integrity_check').all().every(row=>row.integrity_check==='ok'),'REPLAY','Registry integrity check failed.')
  task = JSON.parse(String(db.prepare('SELECT data FROM tasks WHERE id=?').get(taskId)?.data))
  project = JSON.parse(String(db.prepare('SELECT data FROM projects WHERE id=?').get(projectId)?.data))
  assert(task.projectId===projectId && !project.removed && task.contractHash===contractHash &&
    task.repairs===1 && task.runs.length===2 && ['running','failed'].includes(task.state),
    'REPLAY','Not the expected historical pilot.')
} finally { db.close() }
const first=task.runs[0].execution, repair=task.runs[1].execution
assert(first.id===writerId && repair.id===repairId && first.contractHash===contractHash && repair.contractHash===contractHash &&
  first.result.outcome==='completed' && first.result.verification.passed===true && first.result.deterministicFailure===true &&
  first.controlled.writerCheckpoint && first.result.gates.length===3 &&
  first.result.gates.every((g:any)=>g.reason==='static-source' && g.status==='FAIL') &&
  digest(JSON.stringify(repair.initial.work))===first.result.verification.contentsHash,
  'REPLAY','Retained original writer checkpoint does not match pre-repair snapshot.')
const base=path.join(disposableRoot,projectId)
const artifacts=path.join(base,'controller','artifacts',writerId)
const configForFiles={version:2,files:{page:'index.html',fragment:'catalogue.html',stylesheet:'styles.css'}}
const phase=first.controlled.phases.find((p:any)=>p.phase==='quality')
const original=artifactBytes(path.join(artifacts,phase.id),'gate-input.json')
assert(verifyQualityInput(configForFiles,original,repair.initial.work),'REPLAY','Retained input differs from original writer hashes.')
for(const entry of first.controlled.phases.filter((p:any)=>p.phase==='quality')) {
  assert(artifactBytes(path.join(artifacts,entry.id),'gate-input.json').equals(original),'REPLAY','Historical gates staged different inputs.')
}
const checkpointDir=path.join(artifacts,first.result.identity.executionId)
assert(digest(artifactBytes(checkpointDir,'verification.json'))===first.controlled.writerCheckpoint.verificationHash &&
  same(readTermination(checkpointDir).receipt,first.controlled.writerCheckpoint.receipt),'REPLAY','Original writer evidence changed.')

const source = path.join(base,'source')
const loaded=loadContract(source)
const fallback=process.argv.includes('--archive-only')
assert(fallback || (process.platform==='win32' && loaded.status==='valid' && loaded.hash===contractHash && project.root===source),
  'REPLAY','Original Windows project contract is not available or no longer matches. Archive-only replay cannot certify browser acceptance.')
const config=fallback ? {...configForFiles,title:'EV Discovery Studio'} : loaded.contract.verification
const {html}=qualityBuild(config,JSON.parse(original.toString('utf8')))
const output=mkdtempSync(path.join(disposableRoot,'ev-offline-replay-'))
writeFileSync(path.join(output,'index.html'),html,{flag:'wx'})
console.log(JSON.stringify({stage:'retained-compile',status:'PASS',originalInputHash:digest(original),htmlHash:digest(html),output,persistedTask:task.state},null,2))
if(fallback) process.exit(0)
// Exact original contract, not a reconstructed scenario.
const layout=controlledLayout(source,loaded.contract)
const gates=qualityPolicy(loaded.contract)
assert(same(config.files,configForFiles.files),'REPLAY','Approved replay file mapping changed.')
const viewports=loaded.contract.quality.browser_matrix.map((entry:any)=>entry.viewport)
const temp=canonical(mkdtempSync(path.join(tmpdir(),'factory-engine-')))
const results=[]
try {
  for(const gate of gates) {
    const mode='quality-replay-'+gate.kind
    const directory=path.join(temp,mode)
    mkdirSync(directory)
    writeFileSync(path.join(directory,'gate-input.json'),original,{flag:'wx'})
    writeFileSync(path.join(directory,'replay-config.json'),JSON.stringify({expected:config,viewports}),{flag:'wx'})
    const capture=await supervise({cwd:directory,directory,output:directory,mode},'',gate.timeoutMs)
    const result=qualityEvidence(capture,capture.supervisorExit===0 && capture.receipt!==null,directory,gate.kind,viewports,config)
    const dest=path.join(output,gate.kind)
    mkdirSync(dest)
    for(const name of ['receipt.json',...(result.status==='PASS' && gate.kind==='build'?['index.html']:[]),
      ...(result.browser?result.browser.screenshots.map(s=>s.file):[])]) {
      try { copyFileSync(path.join(directory,name),path.join(dest,name)) } catch(error) { if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error }
    }
    const observed={gate:gate.gate,...result}
    writeFileSync(path.join(dest,'gate.json'),JSON.stringify(observed,null,2),{flag:'wx'})
    results.push(observed)
    console.log(JSON.stringify(observed))
  }
} finally {
  assert(contains(canonical(tmpdir()),temp) && /^factory-engine-[a-z0-9]+$/i.test(path.basename(temp)),'REPLAY','Temporary path changed.')
  rmSync(temp,{recursive:true,force:true,maxRetries:4})
}
let review: any
try {
  const dir=path.join(repair.directory,repair.controlled.phaseId)
  assert(task.state==='running' && task.claim && directoryIdentity(repair.directory)===repair.directoryIdentity &&
    directoryIdentity(dir)===repair.controlled.phaseIdentity,'REVIEW','The held writer identity is not available.')
  const config=executionConfiguration(source,loaded.contract)
  assert(same(config.snapshot,project.executionPaths) && config.revision===repair.workspaceRevision,'REVIEW','Original path or revision binding changed.')
  review={ready:true,revision:task.revision, ...reviewedWriterTimeout(repair,readTermination(dir),snapshot(layout),loaded.contract.controlled_native.writes)}
} catch(error) {
  review={ready:false,reason:(error as Error).message}
}
writeFileSync(path.join(output,'review.json'),JSON.stringify(review,null,2),{flag:'wx'})
const report={output,taskId,taskState:task.state,review,
  independentReplay:results.every(result=>result.status==='PASS')?'PASS':'NOT_PASSED',
  note:'Independent replay only. No task state, original artifact, or model execution changed.'}
console.log(JSON.stringify(report,null,2))
writeFileSync(path.join(output,'summary.json'),JSON.stringify(report,null,2),{flag:'wx'})
console.log('EV_REPLAY_REPORT='+path.join(output,'summary.json'))
if(results.some(result=>result.status!=='PASS'))process.exitCode=2
