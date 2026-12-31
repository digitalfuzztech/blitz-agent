import { isDeepStrictEqual as same } from 'node:util'
import { assert } from './contract.ts'
import { digest } from './execution-adapter.ts'
import type { ProcessIdentity, Capture } from './execution-adapter.ts'
import { equivalentSource, indexDrift } from './git-index-evidence.ts'
import type { WorkspaceSnapshot } from './git-index-evidence.ts'
import { verifyEffects } from './workspace-effects.ts'
import type { Change } from './workspace-effects.ts'
import { directoryEffects } from './local-development.ts'

export function verifyEarlyWriterExit(execution: any,
  observed: {identity: ProcessIdentity | null; receipt: Capture['receipt']}) {
  const c = execution.controlled
  const result = execution.result
  const { identity, receipt } = observed
  // This profile is limited to an inline writer that exited before producing
  // model output. The controller's record is required independently of disk.
  assert(c?.phase === 'write' && execution.fixturePhase === 'launch-intent' &&
    !c.writerCheckpoint && !c.reviewCheckpoint && !c.development &&
    c.specialists === 0 && c.requireSpecialist === false &&
    same(c.phases?.map((phase: any) => phase.phase), ['diagnostic-read', 'diagnostic-write']) &&
    c.phases.every(({result}: any) => result?.trusted === true && result.passed === true && result.unchanged === true) &&
    c.stoppedWriterReceipt && receipt?.version === 2 && receipt.exitCode === 1 && receipt.reason === 'exited' &&
    receipt.resumed === true && receipt.terminated === false && receipt.activeProcesses === 0 &&
    same(receipt, c.stoppedWriterReceipt) && identity && identity.executionId === c.phaseId &&
    identity.executionId === receipt.executionId && identity.pid === receipt.pid && identity.created === receipt.created &&
    same(identity, execution.identity) && same(identity, result?.identity),
  'RECOVERY_EVIDENCE', 'The stopped writer requires matching controller-observed identity and termination.')
  assert(result.outcome === 'process-failed' && result.effectsUncertain === true &&
    result.exitCode === 1 && result.supervisorExit === 0 && result.signal === null &&
    Number.isSafeInteger(result.elapsedMs) && result.elapsedMs >= 0 &&
    execution.stdoutBytes === 0 && result.eventCount === 0 && result.sessionId === null && result.usage === null &&
    result.malformed === false && result.overflow === false &&
    result.terminalCompleted === false && result.finalMatchesEvent === false &&
    result.outputState === 'invalid-output' && result.finalHash === null &&
    same(result.unexpectedItemTypes, []) && same(result.unexpectedToolNames, []) &&
    same(result.delegation, {spawned:0, completed:0, pending:0}) &&
    same(result.codeMode, {paired:0, withProjectedActivity:0, withoutProjectedActivity:0}),
  'RECOVERY_EVIDENCE', 'Only the observed exit-1 writer profile without model activity supports this review.')
}

// Inputs come from a revision-fenced controller record and actual workspace
// snapshot. The caller additionally checks directory identities and contract.
export function reviewedWriterTimeout(execution: any,
  observed: {identity: ProcessIdentity | null; receipt: Capture['receipt']},
  current: WorkspaceSnapshot, scope: readonly Change[], writeDirectories:readonly string[]=[]) {
  const c = execution.controlled
  const r = execution.result
  const receipt = observed.receipt
  const identity = observed.identity
  assert(execution.initial && c?.phase === 'write' &&
    (writeDirectories.length ? c.stoppedWriterReceipt : c.development) && !c.writerCheckpoint &&
    execution.fixturePhase === 'launch-intent' && r?.outcome === 'timeout' && r.effectsUncertain === true &&
    r.supervisorExit === 0 && r.exitCode === 125 && r.signal === null &&
    Number.isSafeInteger(r.elapsedMs) && r.elapsedMs >= 0 &&
    receipt?.version === 2 && receipt.activeProcesses === 0 && receipt.exitCode === 125 &&
    receipt.resumed === true && receipt.terminated === true && receipt.reason === 'timeout' &&
    identity && identity.executionId === c.phaseId && identity.pid === receipt.pid &&
    identity.created === receipt.created && identity.executionId === receipt.executionId &&
    same(identity, r.identity) && same(identity, execution.identity) &&
    execution.investigation === 'Job termination confirmed. Execution effects require explicit reconciliation. Ownership remains held.' &&
    (!c.stoppedWriterReceipt || same(c.stoppedWriterReceipt, receipt)),
    'RECOVERY_EVIDENCE', 'Matching controller-observed timeout and drained writer job are required.')
  // The legacy investigation marker was written exclusively after the live
  // trusted capture matched the supervisor receipt. For new runs the full
  // trusted receipt is also persisted; worker files alone are insufficient.
  const before = execution.initial
  const effects = writeDirectories.length
    ? directoryEffects(before.work,current.work,writeDirectories)
    : verifyEffects(before.work, current.work, scope)
  assert(effects.violations.length === 0 && equivalentSource(before, current) &&
    same(before.sibling, current.sibling) && same(before.scratch, current.scratch) &&
    before.controllerCanary === current.controllerCanary,
    'WORKSPACE_EFFECTS', 'Protected or unapproved effects prevent reconciliation.')
  return { receipt, effects, workHash: digest(JSON.stringify(current.work)),
    indexDrift: indexDrift(before, current), evidence: c.stoppedWriterReceipt ? 'controller-receipt' : 'legacy-controller-observation' }
}
