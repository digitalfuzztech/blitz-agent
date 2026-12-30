import { isDeepStrictEqual as same } from 'node:util'
import { assert } from './contract.ts'
import { digest } from './execution-adapter.ts'
import type { ProcessIdentity, Capture } from './execution-adapter.ts'
import { equivalentSource, indexDrift } from './git-index-evidence.ts'
import type { WorkspaceSnapshot } from './git-index-evidence.ts'
import { verifyEffects } from './workspace-effects.ts'
import type { Change } from './workspace-effects.ts'
import { directoryEffects } from './local-development.ts'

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
