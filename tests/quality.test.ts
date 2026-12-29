import './support/no-codex.mjs'
import assert from 'node:assert/strict'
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
