// Read-only evidence audit. No FactoryStore constructor or execution entry points.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, lstatSync, readFileSync, realpathSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { artifactBytes, digest, readTermination, verifyPinnedFiles } from '../src/execution-adapter.ts'
import { controlledLayout } from '../src/controlled-policy.ts'
import { contains, loadContract } from '../src/contract.ts'
import { equivalentSource, snapshot } from '../src/git-index-evidence.ts'
import { verifyEffects } from '../src/workspace-effects.ts'
import { loadReviewedSkills } from '../src/skill-catalogue.ts'
import { compileQualityPage } from '../src/quality-page.ts'

const root = realpathSync.native(new URL('../', import.meta.url))
const operational = '.factory-state/factory.sqlite'
const fixtures = [
  '.factory-tmp/milestone2-ibIBZ6/database/factory.sqlite',
  '.factory-tmp/milestone2-native-write-2a17c954/controller/db/factory.sqlite',
  '.factory-tmp/milestone2-native-write-2a17c955/controller/db/factory.sqlite',
  '.factory-tmp/milestone2-native-write-2a17c954/controller/registration-check/factory.sqlite'
]
function registry(relative: string) {
  const filename = path.resolve(root, relative)
  assert(contains(root, filename) && realpathSync.native(filename) === filename && lstatSync(filename).isFile())
  const before = digest(readFileSync(filename))
  const db = new DatabaseSync(filename, { readOnly: true })
  try {
    db.exec('PRAGMA query_only=ON')
    assert.deepEqual(db.prepare('PRAGMA integrity_check').all().map(row => Object.values(row)[0]), ['ok'])
    const rows = (table: 'projects' | 'tasks') => db.prepare(`SELECT id, data FROM ${table} ORDER BY id`).all().map(row => {
      const record = JSON.parse(String(row.data))
      assert.equal(record.id, row.id)
      return record
    })
    const projects = rows('projects')
    const tasks = rows('tasks')
    assert(tasks.every(task => projects.some(project => project.id === task.projectId)))
    return { relative, before, filename, projects, tasks,
      indexes: db.prepare("SELECT name FROM sqlite_schema WHERE type='index' AND sql IS NOT NULL ORDER BY name")
        .all().map(row => row.name) }
  } finally { db.close() }
}

const registries = [operational, ...fixtures].map(registry)
const main = registries[0]
const b403 = main.tasks.find(task => task.id === 'quality-b403-approved-acceptance')
assert(b403 && b403.state === 'succeeded' && !b403.claim && b403.repairs === 0 && b403.runs.length === 1)
const run = b403.runs[0]
const e = run.execution
assert.equal(e.id, '5dbdaac7-51d0-4d17-8412-b6e42655debe')
assert.equal(run.outcome, 'succeeded')
assert(run.endedAt)
const registered = main.projects.find(project => project.id === b403.projectId)
assert(registered && !registered.removed && contains(root, registered.root))
const loaded = loadContract(registered.root)
assert.equal(loaded.status, 'valid')
assert.equal(loaded.hash, e.contractHash)
assert.equal(b403.contractHash, e.contractHash)
const layout = controlledLayout(registered.root, loaded.contract)
assert.equal(e.directory, path.join(loaded.contract.reporting.artifact_root, e.id))
const phaseDir = (id: string) => {
  assert.match(id, /^[0-9a-f-]{36}$/)
  return path.join(e.directory, id)
}
const phases = e.controlled.phases
assert.deepEqual(phases.map((phase: any) => phase.phase), ['diagnostic-read', 'diagnostic-write', 'plan', 'quality', 'quality', 'quality'])
function cleanReceipt(directory: string, expected?: any) {
  const { identity, receipt } = readTermination(directory)
  assert(receipt && receipt.executionId === path.basename(directory) && receipt.activeProcesses === 0 &&
    receipt.exitCode === 0 && receipt.reason === 'exited' && !receipt.terminated)
  if (expected) assert.deepEqual(receipt, expected)
  return identity
}
for (const phase of phases.slice(0, 2)) {
  assert(phase.result.passed === true && phase.result.trusted === true && phase.result.unchanged === true)
  cleanReceipt(phaseDir(phase.id), phase.result.receipt)
}
const planner = phases[2]
const writerId = '1923b056-7d3e-4e7b-ba50-8bcd653d489e'
assert.equal(planner.id, '00e834ca-c2b9-4ca6-98ed-8d015e893214')
assert.equal(e.result.identity.executionId, writerId)
const eventMetadata = (directory: string) => artifactBytes(directory, 'events.jsonl').toString('utf8').trim()
  .split(/\r?\n/).map(line => JSON.parse(line))
function verifiedTurn(directory: string, result: any, receipt?: any) {
  assert.deepEqual(cleanReceipt(directory, receipt), result.identity)
  assert(result.terminalCompleted === true && result.finalMatchesEvent === true && result.outcome === 'completed' &&
    result.supervisorExit === 0 && result.effectsUncertain === false && result.exitCode === 0)
  assert.deepEqual(result.unexpectedItemTypes, [])
  assert.deepEqual(result.unexpectedToolNames, [])
  const final = artifactBytes(directory, 'final.json')
  assert.equal(digest(final), result.finalHash)
  const events = eventMetadata(directory)
  assert.equal(events.length, result.eventCount)
  assert.equal(events.at(-1).type, 'turn.completed')
  return { final: JSON.parse(final.toString('utf8')), events }
}
const planned = verifiedTurn(phaseDir(planner.id), planner.result, planner.result.receipt)
assert.equal(planner.result.delegationPolicy, 'targeted-child-status')
assert.deepEqual(planner.result.delegation, { spawned: 1, completed: 1, pending: 0 })
assert.deepEqual(planned.final, e.controlled.development.plan)
assert.equal(planned.final.specialists.length, 1)
assert.equal(planned.final.specialists[0].permissions, 'read-only')
assert(planned.events.some(event => event.toolName === 'wait' && event.type === 'item.completed' &&
  event.receiverCount === 1 && event.agentStates.includes('completed')))
const written = verifiedTurn(phaseDir(writerId), e.result)
assert.deepEqual(written.final, { status: 'ok' })
assert.deepEqual(e.result.delegation, { spawned: 0, completed: 0, pending: 0 })
assert(written.events.every(event => !['collab_tool_call', 'sub_agent_activity'].includes(event.itemType)))
const [skill] = loadReviewedSkills(loaded.contract, registered.root, layout.work, ['disclosure-label'])
const writerSkills = e.controlled.skills
assert.equal(writerSkills.length, 1)
assert(writerSkills[0].id === skill.id && writerSkills[0].instructionHash === digest(skill.instructions) &&
  writerSkills[0].loading === 'explicit-reviewed-writer-input')
const initial = e.initial
const current = snapshot(layout)
assert(equivalentSource(initial, current))
for (const key of ['sibling', 'scratch', 'controllerCanary'] as const) assert.deepEqual(current[key], initial[key])
const diff = verifyEffects(initial.work, current.work, loaded.contract.controlled_native.writes)
assert.deepEqual(diff, { changes: [{ path: 'faq.json', operation: 'modify' }], violations: [] })
const verificationBytes = artifactBytes(phaseDir(writerId), 'verification.json')
const verified = JSON.parse(verificationBytes.toString('utf8'))
assert.deepEqual(verified, e.result.verification)
assert(verified.passed === true && verified.contentsHash === digest(JSON.stringify(current.work)) &&
  verified.executionId === e.id && verified.contractHash === e.contractHash && verified.revision === e.workspaceRevision)
assert.deepEqual(verified.changes, diff.changes)
assert.deepEqual(verified.violations, [])
const recovery = e.controlled.qualityRecovery
assert.equal(recovery.verificationHash, digest(verificationBytes))
assert.equal(recovery.previousHeartbeat - recovery.previousStarted, recovery.activeMsCharged)
assert(recovery.resumedAt > recovery.previousHeartbeat && recovery.activeMsCharged > 0)
assert.equal(recovery.priorInvestigation, 'Quality gates must receive the same verified writer snapshot.')
assert.deepEqual(b403.events.map((event: any) => event.to), ['queued', 'ready', 'running', 'verifying', 'verifying', 'succeeded'])
assert.equal(e.result.qualitySnapshot, verified.contentsHash)
const gateResults = e.result.gates.map((gate: any, index: number) => {
  const phase = phases[index + 3]
  const directory = phaseDir(phase.id)
  assert.equal(gate.artifact, `${e.id}/${phase.id}/gate.json`)
  assert.equal(gate.executionId, e.id)
  assert.equal(gate.contractHash, e.contractHash)
  assert.equal(gate.taskId, b403.id)
  assert.equal(gate.projectId, b403.projectId)
  assert(gate.required && gate.status === 'PASS' && gate.supervisorExit === 0)
  assert.deepEqual(gate, phase.result)
  assert.deepEqual(gate, JSON.parse(artifactBytes(directory, 'gate.json').toString('utf8')))
  assert(run.evidence.some((entry: any) => entry.gate === gate.gate && entry.passed === true && entry.artifact === gate.artifact))
  cleanReceipt(directory, gate.receipt)
  const input = artifactBytes(directory, 'gate-input.json')
  assert.equal(digest(input), current.work['faq.json'])
  const data = JSON.parse(input.toString('utf8'))
  assert.deepEqual(data, loaded.contract.verification.expected)
  if (gate.kind === 'build') {
    const output = artifactBytes(directory, gate.build.file)
    assert.equal(digest(output), gate.build.sha256)
    assert.equal(output.toString('utf8'), compileQualityPage(data))
  }
  if (gate.kind === 'browser') {
    assert.equal(gate.browser.consoleErrors, 0)
    assert.deepEqual(gate.browser.screenshots.map((shot: any) => [shot.width, shot.height]), [[1280,800],[390,844]])
    for (const shot of gate.browser.screenshots) {
      const png = artifactBytes(directory, shot.file)
      assert.equal(digest(png), shot.sha256)
      assert.equal(png.subarray(0,8).toString('hex'), '89504e470d0a1a0a')
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [shot.width,shot.height])
      assert(shot.content && shot.interaction && shot.accessible && shot.layout)
    }
  }
  return { gate: gate.gate, status: gate.status, durationMs: gate.durationMs, artifact: gate.artifact,
    build: gate.build, browser: gate.browser }
})
assert.deepEqual(gateResults.map((gate: any) => gate.gate), ['build', 'test', 'browser'])

for (const reg of registries) assert.equal(digest(readFileSync(reg.filename)), reg.before)
for (const id of ['quality-b401-approved-acceptance', 'quality-b402-approved-acceptance']) {
  const task = main.tasks.find(row => row.id === id)
  assert(task?.state === 'failed' && !task.claim && task.runs[0].execution.result.effectsReviewed)
}
const repair = main.tasks.find(row => row.id === 'quality-b403-offline-fail')
assert(repair?.state === 'succeeded' && repair.repairs === 1 && !repair.claim && repair.runs.length === 2)
assert.equal(repair.runs[0].execution.result.deterministicFailure, true)
assert(repair.runs[1].execution.result.gates.every((gate: any) => gate.status === 'PASS'))
assert(!main.tasks.some(task => task.claim))
const retainedFiles = new Map<string, string>()
function retain(filename: string) {
  const absolute = path.resolve(filename)
  assert(contains(root, absolute) && realpathSync.native(absolute) === absolute && lstatSync(absolute).isFile())
  const relative = path.relative(root, absolute)
  retainedFiles.set(relative, digest(artifactBytes(path.dirname(absolute), path.basename(absolute))))
}
for (const reg of registries) {
  for (const task of reg.tasks) {
    for (const run of task.runs) {
      const execution = run.execution
      if (!execution) continue
      const directory = execution.directory
      assert(contains(root, directory) && realpathSync.native(directory) === directory)
      for (const item of run.evidence ?? []) retain(path.join(path.dirname(directory), item.artifact))
      for (const phase of execution.controlled?.phases ?? []) {
        const phaseDirectory = path.join(directory, phase.id)
        if (phase.result?.receipt) retain(path.join(phaseDirectory, 'receipt.json'))
        if (phase.phase === 'plan') {
          retain(path.join(phaseDirectory, 'events.jsonl'))
          if (phase.result.outputState === 'valid') retain(path.join(phaseDirectory, 'final.json'))
        }
      }
      for (const gate of execution.result?.gates ?? []) {
        const artifact = path.join(path.dirname(directory), gate.artifact)
        retain(artifact)
        const gateDirectory = path.dirname(artifact)
        for (const filename of ['gate-input.json', 'receipt.json']) retain(path.join(gateDirectory, filename))
        if (gate.build) retain(path.join(gateDirectory, gate.build.file))
        if(gate.artifacts?.some(({file}:any)=>file==='package-build.json')) for(const output of gate.artifacts) {
          const root=path.join(gateDirectory,'gate-output')
          assert.equal(digest(artifactBytes(root,output.file)),output.sha256)
          retain(path.join(root,output.file))
        }
        for (const shot of gate.browser?.screenshots ?? []) {
          assert(/^viewport-\d+\.png$/.test(shot.file))
          const locations=[gateDirectory,path.join(gateDirectory,'gate-output')].filter(root=>existsSync(path.join(root,shot.file)))
          assert.equal(locations.length,1,'A retained screenshot must have one recognized evidence location.')
          const [root]=locations
          assert.equal(digest(artifactBytes(root,shot.file)),shot.sha256)
          retain(path.join(root,shot.file))
        }
      }
      if (execution.result?.identity?.executionId) {
        const writer = execution.controlled ? path.join(directory, execution.result.identity.executionId) : directory
        retain(path.join(writer, 'events.jsonl'))
        retain(path.join(writer, 'receipt.json'))
        if (execution.result.outputState === 'valid') retain(path.join(writer, 'final.json'))
      }
    }
  }
}
const directories = readdirSync(path.join(root, '.factory-tmp'), { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.isSymbolicLink()).map(entry => entry.name)
console.log(JSON.stringify({
  pinnedBindingFilesVerified: verifyPinnedFiles().length,
  retainedEvidence: { files: retainedFiles.size, fingerprint: digest(JSON.stringify([...retainedFiles].sort())) },
  registries: registries.map(reg => ({ path: reg.relative, sha256: reg.before, integrity: 'ok', indexes: reg.indexes,
    projects: reg.projects.map(project => ({ id: project.id, removed: project.removed })),
    tasks: reg.tasks.map(task => ({ id: task.id, state: task.state, held: !!task.claim,
      stale: !!task.claim && Date.now() - task.claim.heartbeat >= 30_000, repairs: task.repairs,
      runs: task.runs.map((entry: any) => ({ id: entry.execution?.id ?? entry.id, outcome: entry.execution?.result?.outcome,
        directory: entry.execution && path.relative(root, entry.execution.directory) })) })) })),
  b403: { task: b403.id, execution: e.id, planner: planner.id, writer: writerId, gates: gateResults,
    changes: diff.changes, recovery, skill: skill.id, contractHash: e.contractHash, contentsHash: verified.contentsHash,
    observedElapsedMs: b403.elapsedMs, planMs: planner.result.elapsedMs, writerMs: e.result.elapsedMs,
    usage: { planner: planner.result.usage, writer: e.result.usage } },
  specimenDirectories: directories
}, null, 2))
