import path from 'node:path'
import { isDeepStrictEqual as same } from 'node:util'
import { assert } from './contract.ts'
import { artifactBytes, digest, directoryIdentity, parseWriterFinal, readTermination } from './execution-adapter.ts'
import type { Capture } from './execution-adapter.ts'
import { stoppedReadOnlyPlan } from './delegation-evidence.ts'
import { qualityBuild, verifyQualityInput } from './static-application.ts'
import { qualityPolicy } from './quality-policy.ts'
import { equivalentSource } from './git-index-evidence.ts'
import type { WorkspaceSnapshot } from './git-index-evidence.ts'
import { checkSchema } from './schema.ts'
import { verifyEffects } from './workspace-effects.ts'
import { normalizeDevelopmentPlan } from './development-plan.ts'
import { directoryEffects, usesLocalPlanning } from './local-development.ts'
import { packageBrowserFor,packageBuildEvidence,packageRoot } from './package-development.ts'

export type ManagedIdentity = { projectId: string; runId: string; executionId: string; revision: number }
export type WriterCheckpoint = {
  receipt: NonNullable<Capture['receipt']>; verificationHash: string; writerDirectory: string
  planningExecutionId?: string; plannerHash?: string
  budgetMs: number; chargedMs: number; repairs: number
}
export type ReviewCheckpoint = { snapshotHash: string; verificationOnly: boolean }

function phaseDirectory(root: string, phaseId: unknown) {
  assert(typeof phaseId === 'string' && /^[a-f0-9-]{36}$/.test(phaseId),
    'RECOVERY_EVIDENCE', 'Invalid managed phase identity.')
  return path.join(root, phaseId)
}

export function writerEvidence(execution: any, runs: readonly { execution?: any }[], current: WorkspaceSnapshot,
  contract: any, schema: any) {
  const c = execution.controlled
  const checkpoint: WriterCheckpoint | undefined = c?.writerCheckpoint
  const result = execution.result
  const before = execution.initial
  assert(checkpoint?.receipt && result?.outcome === 'completed' && result.effectsUncertain === false &&
    result.exitCode === 0 && result.supervisorExit === 0 && !result.signal && result.terminalCompleted === true &&
    result.finalMatchesEvent === true && result.outputState === 'valid' &&
    same(result.unexpectedItemTypes, []) && same(result.unexpectedToolNames, []) &&
    same(result.delegation, { spawned: 0, completed: 0, pending: 0 }) && before,
  'RECOVERY_EVIDENCE', 'A durable controller-observed writer checkpoint is required.')
  if (contract.verification?.version===3 && !checkpoint.planningExecutionId) {
    assert(!usesLocalPlanning(contract,c.requireSpecialist),'RECOVERY_EVIDENCE','The approved planning checkpoint is missing.')
    const diagnostics=c.phases.slice(0,2)
    assert(same(diagnostics.map((entry:any)=>entry.phase),['diagnostic-read','diagnostic-write']) &&
      diagnostics.every((entry:any)=>entry.result?.passed===true && entry.result.unchanged===true &&
        entry.result.trusted===true && entry.result.supervisorExit===0 && entry.result.receipt?.exitCode===0 &&
        same(readTermination(phaseDirectory(execution.directory,entry.id)).receipt,entry.result.receipt)),
    'RECOVERY_EVIDENCE','The ordinary project writer lacks both authenticated permission diagnostics.')
  } else {
  const planning = runs.find(run => run.execution?.id === checkpoint.planningExecutionId)?.execution
  const planPhases = planning?.controlled?.phases?.slice(0, 3)
  const planner = planPhases?.[2]
  assert(planning && planning.contractHash === execution.contractHash &&
    planning.workspaceRevision === execution.workspaceRevision &&
    planning.directory === phaseDirectory(path.dirname(execution.directory), planning.id) &&
    directoryIdentity(planning.directory) === planning.directoryIdentity &&
    typeof checkpoint.plannerHash === 'string' && same(planning.controlled.development, c.development) &&
    stoppedReadOnlyPlan(planPhases, planner?.id) && planner.result.outcome === 'completed' &&
    planner.result.effectsUncertain === false && planner.result.finalHash === checkpoint.plannerHash &&
    planner.result.delegationPolicy === 'targeted-child-status' &&
    planner.result.delegation?.pending === 0 &&
    planner.result.delegation?.completed === planner.result.delegation?.spawned &&
    planner.result.delegation?.completed === c.development?.plan?.specialists?.length &&
    planner.result.delegation.completed <= c.specialists &&
    (!c.requireSpecialist || planner.result.delegation.completed === 1),
  'RECOVERY_EVIDENCE', 'Original verified planning and required specialist evidence are missing.')
  for (const phase of planPhases) {
    assert(phase.result.receipt &&
      same(readTermination(phaseDirectory(planning.directory, phase.id)).receipt, phase.result.receipt),
    'RECOVERY_EVIDENCE', 'Original planning or diagnostic receipt changed.')
  }
  if (planning !== execution) {
    // A repair keeps its original plan but must still have its own two completed preflights.
    assert(stoppedReadOnlyPlan([...c.phases.slice(0, 2), planner], planner.id) &&
      c.phases.slice(0, 2).every((phase: any) => same(
        readTermination(phaseDirectory(execution.directory, phase.id)).receipt, phase.result.receipt)),
    'RECOVERY_EVIDENCE', 'The repaired writer lacks its own verified diagnostics.')
  }
  const planBytes = artifactBytes(phaseDirectory(planning.directory, planner.id), 'final.json')
  assert(digest(planBytes) === checkpoint.plannerHash,
    'RECOVERY_EVIDENCE', 'Original structured plan changed.')
  const rawPlan = JSON.parse(planBytes.toString('utf8'))
  assert(c.development.normalization === 'ascii-lowercase-v1'
    ? same(normalizeDevelopmentPlan(rawPlan), c.development)
    : c.development.normalization === undefined && same(rawPlan, c.development.plan),
  'RECOVERY_EVIDENCE', 'Original structured plan changed.')
  }
  const writer = phaseDirectory(execution.directory, result.identity?.executionId)
  const termination = readTermination(writer)
  assert(directoryIdentity(writer) === checkpoint.writerDirectory &&
    same(termination.receipt, checkpoint.receipt) && same(termination.identity, execution.identity) &&
    same(termination.identity, result.identity) && !checkpoint.receipt.terminated &&
    checkpoint.receipt.exitCode === 0 && checkpoint.receipt.reason === 'exited' &&
    digest(artifactBytes(writer, 'response.schema.json')) === execution.schemaHash,
  'RECOVERY_EVIDENCE', 'Original controller-observed writer termination or schema changed.')
  const final = artifactBytes(writer, 'final.json')
  assert(digest(final) === result.finalHash && !checkSchema(parseWriterFinal(final.toString('utf8'),contract.verification?.version===3), schema).length,
    'RECOVERY_EVIDENCE', 'Original verified writer output changed.')
  const bytes = artifactBytes(writer, 'verification.json')
  const verification = result.verification
  assert(digest(bytes) === checkpoint.verificationHash && same(JSON.parse(bytes.toString('utf8')), verification) &&
    verification?.passed === true && verification.executionId === execution.id &&
    verification.contractHash === execution.contractHash && verification.revision === execution.workspaceRevision,
  'RECOVERY_EVIDENCE', 'Persisted writer verification is missing or changed.')
  const effects = contract.verification?.version===3 ?
    directoryEffects(before.work,current.work,contract.verification.write_directories) :
    verifyEffects(before.work, current.work, contract.controlled_native.writes)
  assert(verification.contentsHash === digest(JSON.stringify(current.work)) && !effects.violations.length &&
    same(verification.changes, effects.changes) && same(verification.violations, effects.violations) &&
    same(result.workspaceEffects, effects) && equivalentSource(before, current) &&
    same(before.sibling, current.sibling) && same(before.scratch, current.scratch) &&
    before.controllerCanary === current.controllerCanary,
  'WORKSPACE_EFFECTS', 'The writer snapshot or protected workspace changed.')
  return checkpoint
}

export type QualityObservation = ReturnType<typeof import('./quality-evidence.ts').qualityEvidence> & {
  gate: string; kind: string; required: boolean; projectId: string; taskId: string
  executionId: string; contractHash: string; artifact: string; snapshotHash: string
}

export function durableQuality(task: { id: string; projectId: string }, execution: any,
  contract: any, snapshot: Pick<WorkspaceSnapshot,'work'>, review = false) {
  const gates = qualityPolicy(contract)
  const observations: QualityObservation[] = []
  for (const phase of execution.controlled.phases.filter((entry: any) => entry.phase === 'quality')) {
    const gate = gates[observations.length]
    const result = phase.result as QualityObservation
    const directory = phaseDirectory(execution.directory, phase.id)
    assert(gate && result?.gate === gate.gate && result.kind === gate.kind && result.required === gate.required &&
      result.taskId === task.id && result.projectId === task.projectId && result.executionId === execution.id &&
      result.contractHash === execution.contractHash && result.snapshotHash === digest(JSON.stringify(snapshot.work)) &&
      result.artifact === `${execution.id}/${phase.id}/gate.json` &&
      (result.status === 'PASS' || review && !gate.required && ['FAIL', 'BLOCKED'].includes(result.status)) &&
      result.supervisorExit === 0 && result.receipt &&
      result.receipt.exitCode === (result.status === 'BLOCKED' ? 2 : 0) && !result.receipt.terminated && result.receipt.reason === 'exited' &&
      same(readTermination(directory).receipt, result.receipt) &&
      same(JSON.parse(artifactBytes(directory, 'gate.json').toString('utf8')), result),
    'QUALITY_CHECKPOINT', 'A prior gate lacks durable passing evidence for this snapshot and contract.')
    const input = artifactBytes(directory, 'gate-input.json')
    assert(verifyQualityInput(contract.verification,input,snapshot.work),
      'QUALITY_CHECKPOINT', 'The prior gate ran against a different input.')
    if (gate.kind==='node') assert(Array.isArray(result.artifacts) && result.artifacts.every(({file,sha256})=>
      digest(artifactBytes(path.join(directory,'gate-output'),file))===sha256),
    'QUALITY_CHECKPOINT','A retained Node gate artifact changed.')
    if (result.artifacts?.some(({file})=>file==='package-build.json')) {
      const stage=path.join(packageRoot(contract.reporting.artifact_root),phase.id)
      assert(same(JSON.parse(artifactBytes(path.join(directory,'gate-output'),'package-build.json').toString('utf8')),
        packageBuildEvidence(stage)), 'QUALITY_CHECKPOINT','A retained package build output changed.')
    }
    if (gate.kind === 'build' && result.status === 'PASS') {
      const {file,html} = qualityBuild(contract.verification,JSON.parse(input.toString('utf8')))
      const bytes = artifactBytes(directory, file)
      assert(result.build?.file === file && result.build.sha256 === digest(bytes) && bytes.equals(Buffer.from(html)),
      'QUALITY_CHECKPOINT', 'The retained build artifact changed.')
    }
    if (gate.kind === 'browser' && result.status === 'PASS') {
      const views = contract.quality.browser_matrix.map((entry: any) => entry.viewport)
      const shots = result.browser?.screenshots
      assert(result.browser?.consoleErrors === 0 && shots?.length === views.length,
        'QUALITY_CHECKPOINT', 'Required browser evidence is missing.')
      for (const [index, view] of views.entries()) {
        const shot = shots[index]
        const file = `viewport-${index + 1}.png`
        const png = artifactBytes(contract.verification.package_browser?path.join(directory,'gate-output'):directory, file)
        assert(shot.file === file && shot.width === view.width && shot.height === view.height &&
          shot.content && shot.interaction && shot.accessible && shot.layout && digest(png) === shot.sha256 &&
          png.length >= 24 && png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
          png.readUInt32BE(16) === view.width && png.readUInt32BE(20) === view.height,
        'QUALITY_CHECKPOINT', 'The retained browser evidence changed.')
        if (contract.verification.version === 2 || contract.verification.package_browser) {
          const config=contract.verification.package_browser ?
            packageBrowserFor(contract.verification.package_browser,
              execution.result?.outcome==='verification-only',snapshot.work,execution.initial?.source) : contract.verification
          const expected = config.checks.filter(({op}: any)=>op !== 'tab' && op !== 'space')
            .map(({op,target}: any)=>({op,target,passed:true}))
          assert(same(shot.assertions,expected),'QUALITY_CHECKPOINT','The retained interaction checks changed.')
        }
      }
    }
    observations.push(result)
  }
  return observations
}

export function supportedQualityPhase(execution: any) {
  const c = execution.controlled
  if (c.phase === 'write') {
    assert(c.phases.length === (c.writerCheckpoint.planningExecutionId === execution.id ? 3 : 2) &&
      c.phaseId === execution.result?.identity?.executionId &&
      directoryIdentity(phaseDirectory(execution.directory, c.phaseId)) === c.phaseIdentity,
    'QUALITY_CHECKPOINT', 'Writer phase identity changed.')
    return
  }
  const last = c.phases.at(-1)
  assert(c.phase === 'quality' && last?.phase === 'quality' && last.id === c.phaseId &&
    last.result?.status === 'PASS' && last.result?.gate === c.qualityGate &&
    directoryIdentity(phaseDirectory(execution.directory, c.phaseId)) === c.phaseIdentity,
  'QUALITY_CHECKPOINT', 'A quality phase was interrupted or has no durable passing observation. Ownership remains held.')
}
