// Narrow reviewed recovery of the one known, completed b403 writer. No
// process launch authority, model retry, or arbitrary claim reconciliation.
import { isDeepStrictEqual } from 'node:util'
import { assert } from './contract.ts'
import { digest } from './execution-adapter.ts'
import { equivalentSource } from './git-index-evidence.ts'
import type { WorkspaceSnapshot } from './git-index-evidence.ts'
import { verifyEffects, writeVerificationPassed } from './workspace-effects.ts'
import { stoppedReadOnlyPlan } from './delegation-evidence.ts'

export const b403Task = 'quality-b403-approved-acceptance'
export const b403Project = 'native-test-quality-b403'
export const b403Writer = '1923b056-7d3e-4e7b-ba50-8bcd653d489e'
export const b403Plan = '00e834ca-c2b9-4ca6-98ed-8d015e893214'
export const b403Failure = 'Quality gates must receive the same verified writer snapshot.'
const observedWriter = {executionId:b403Writer,pid:12156,created:'134430072687716433'}
const writerHash = 'a29ee2b15c494311c52521766e44af56a3ad2248e7a8ab465e5206463c13d288'
const planHash = '7296c7159000dcdaafd6a15ae9d3350b21e4ee5d3aa86e554b8a86451c26b4ae'
const same = isDeepStrictEqual

export function assertB403RecoveryState(task: any) {
  const e = task?.runs?.[0]?.execution, c = e?.controlled, r = e?.result
  assert(task?.id === b403Task && task.projectId === b403Project && task.state === 'verifying' &&
    task.claim && task.runs.length === 1 && task.repairs === 0 && e?.initial &&
    e.fixturePhase === 'launch-intent' && e.investigation === b403Failure &&
    c?.phase === 'write' && c.phaseId === b403Writer && !c.qualityRecovery &&
    c.requireSpecialist === true && c.specialists === 1 && c.development?.plan?.specialists?.length === 1 &&
    c.phases?.length === 3 && c.phases[2].id === b403Plan && stoppedReadOnlyPlan(c.phases,b403Plan) &&
    task.events.at(-1)?.from === 'running' && task.events.at(-1)?.to === 'verifying' &&
    task.events.at(-1)?.reason === 'Process completed with a verified receipt.' &&
    task.events.at(-1)?.runId === task.runs[0].id && !task.runs[0].endedAt && task.runs[0].evidence.length === 0 &&
    r?.outcome === 'completed' && r.exitCode === 0 && r.signal === null && r.supervisorExit === 0 &&
    r.eventCount === 17 && r.malformed === false && r.outputState === 'valid' && r.overflow === false &&
    r.terminalCompleted === true && r.finalMatchesEvent === true && r.effectsUncertain === false &&
    r.codeModePolicy === 'controlled-native-projected-metadata' &&
    same(r.unexpectedItemTypes,[]) && same(r.unexpectedToolNames,[]) &&
    same(r.delegation,{spawned:0,completed:0,pending:0}) &&
    same(r.identity,observedWriter) && same(e.identity,observedWriter) && r.finalHash === writerHash &&
    !r.verification && !r.gates &&
    same(r.workspaceEffects,{changes:[{path:'faq.json',operation:'modify'}],violations:[]}),
  'RECOVERY_EVIDENCE','Not the exact completed b403 writer and missing handoff checkpoint.')
  const p = c.phases[2].result
  assert(p.outcome === 'completed' && p.effectsUncertain === false && p.finalHash === planHash &&
    p.delegationPolicy === 'targeted-child-status' && p.codeModePolicy === 'controlled-native-projected-metadata' &&
    same(p.delegation,{spawned:1,completed:1,pending:0}) &&
    same(p.unexpectedItemTypes,[]) && same(p.unexpectedToolNames,[]),
  'RECOVERY_EVIDENCE','The persisted child-bound b403 plan is not the observed one.')
  return e
}

export function validateB403WriterHandoff(task: any, current: WorkspaceSnapshot, contract: any, verification: unknown) {
  const e = assertB403RecoveryState(task)
  const before = e.initial as WorkspaceSnapshot
  assert(contract.verification?.input === 'faq.json' &&
    same(contract.controlled_native?.writes,[{path:'faq.json',operation:'modify'}]) &&
    same(contract.controlled_native?.checks,[]) && equivalentSource(before,current) &&
    same(before.sibling,current.sibling) && same(before.scratch,current.scratch) &&
    before.controllerCanary === current.controllerCanary,
  'RECOVERY_EVIDENCE','The b403 contract or protected workspace changed.')
  const effects = verifyEffects(before.work,current.work,contract.controlled_native.writes)
  assert(same(effects,e.result.workspaceEffects) && !effects.violations.length,
    'RECOVERY_EVIDENCE','The original authorized writer effects no longer match.')
  const checks = contract.controlled_native.checks.map((check: any) => ({
    gate:check.gate,passed:current.work[check.path]===check.sha256
  }))
  const expected = {...effects,checks,passed:writeVerificationPassed(checks,contract.controlled_native,false),
    contentsHash:digest(JSON.stringify(current.work)),executionId:e.id,contractHash:e.contractHash,revision:e.workspaceRevision}
  // Durable 'verifying' plus the precise later catch proves the original
  // transaction returned after the exclusive controller write succeeded.
  // The file is NOT used alone: recompute the complete original handoff
  // from the unchanged protected snapshot and cross-check every field.
  assert(expected.passed && same(verification,expected),'RECOVERY_EVIDENCE',
    'Controller verification.json does not match the current exact writer snapshot.')
  return expected
}

export function recoveryBudget(task: any, now: number, limits: {max_run_seconds:number}, timeoutSeconds: number) {
  const {started,heartbeat}=task.claim
  assert([started,heartbeat,now,task.elapsedMs,limits.max_run_seconds,timeoutSeconds].every(Number.isFinite) &&
    started <= heartbeat && now-heartbeat >= 30_000 && task.elapsedMs >= 0,
    'CLAIM_NOT_STALE','Original controller must be stopped and its heartbeat stale.')
  const activeMsCharged=heartbeat-started
  const remaining=Math.min(timeoutSeconds*1000-activeMsCharged,
    limits.max_run_seconds*1000-task.elapsedMs-activeMsCharged)
  assert(remaining > 0,'LIMIT_EXHAUSTED','No original execution budget remains for non-model verification.')
  return {activeMsCharged,remaining}
}
