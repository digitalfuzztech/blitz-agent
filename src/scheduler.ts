import { assert } from './contract.ts'
import type { FactoryStore } from './store.ts'

type Task = ReturnType<FactoryStore['task']>
const tokenFields = ['input_tokens', 'cached_input_tokens', 'output_tokens', 'reasoning_output_tokens'] as const

function usage(task: Task) {
  const observations = task.runs.flatMap(({ execution }) => [
    ...execution?.controlled?.phases.filter(phase => phase.phase === 'plan').map(phase =>
      ({ phase: 'plan', run: execution.id, tokens: (phase.result as { usage?: object })?.usage })) ?? [],
    { phase: 'execution', run: execution?.id, tokens: execution?.result?.usage }
  ]).flatMap(({ phase, run, tokens }) => {
    const known = tokenFields.flatMap(key => {
      const value = (tokens as Record<string, unknown> | undefined)?.[key]
      return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? [[key, value]] : []
    })
    return known.length ? [{ phase, executionId: run, tokens: Object.fromEntries(known) }] : []
  })
  return { observations, monetary: 'unavailable' }
}

function operation(task: Task, states: Map<string, string>, store: FactoryStore, held: boolean) {
  const run = task.runs.at(-1)
  const execution = run?.execution
  if (task.claim) {
    if (store.now() - task.claim.heartbeat < 30_000) return { state: 'active', action: 'Wait for the current supervised execution.' }
    if (task.queueApproval && task.state === 'verifying' && execution?.controlled?.writerCheckpoint &&
      execution.result?.effectsUncertain === false && (execution.controlled.phase === 'write' ||
        (execution.controlled.phase === 'quality' && execution.controlled.phases.at(-1)?.id === execution.controlled.phaseId &&
          (execution.controlled.phases.at(-1)?.result as { status?: string })?.status === 'PASS'))) {
      return { state: 'quality-recovery-candidate', action: 'Revalidate the writer checkpoint before continuing deterministic gates.' }
    }
    return { state: 'held', action: 'Inspect retained evidence and reconcile the stale claim before scheduling more work.' }
  }
  if (task.state === 'awaiting_review') {
    return { state: 'awaiting-review', action: 'Use task review with the current identities and revision.' }
  }
  if (!['queued', 'ready'].includes(task.state)) {
    return { state: task.state, action: task.state === 'blocked' ? 'Inspect the last transition and explicitly revalidate.' : null }
  }
  if (task.runs.length) return { state: 'prior-attempt', action: 'Review the prior attempt. The scheduler never redispatches it.' }
  if (!task.queueApproval) return { state: 'unapproved', action: 'Submit a new task with queue add and explicit approval.' }
  const dependencies = task.dependencies.filter(id => states.get(id) !== 'succeeded')
    .map(id => ({ id, state: states.get(id) ?? 'missing' }))
  if (dependencies.length) return { state: 'waiting-dependency', dependencies,
    action: 'Resolve the listed prerequisites. Only succeeded dependencies unlock work.' }
  const approval = task.queueApproval
  try {
    const { validation } = store.lookup(task.projectId)
    if (validation.status !== 'valid' || validation.hash !== approval.contractHash) {
      return { state: 'contract-blocked', action: 'Review the current contract and submit a newly approved task.' }
    }
    const { limits } = validation.contract
    if (task.elapsedMs >= limits.max_run_seconds * 1000 || task.repairs > limits.max_repair_cycles ||
      limits.cost.enforcement === 'hard' || limits.cost.unavailable_action !== 'human-review' || !approval.costReviewed) {
      return { state: 'budget-blocked', action: 'Review the task and project budget before authorizing further work.' }
    }
  } catch {
    return { state: 'contract-blocked', action: 'Inspect the registered project root and contract.' }
  }
  return held ? { state: 'resource-blocked', action: 'Wait for the exclusive execution slot to be released.' } :
    { state: 'eligible', action: null }
}

export function queueReport(store: FactoryStore) {
  const tasks = store.listTasks().sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const states = new Map(tasks.map(task => [task.id, task.state]))
  const held = tasks.some(task => task.claim)
  return {
    scheduler: store.schedulerStatus(),
    tasks: tasks.map(task => {
      const run = task.runs.at(-1)
      const execution = run?.execution
      return { id: task.id, projectId: task.projectId, revision: task.revision, state: task.state,
        createdAt: task.createdAt, approvedAt: task.queueApproval?.approvedAt, ownershipHeld: !!task.claim,
        contractHash: task.queueApproval?.contractHash ?? execution?.contractHash ?? task.contractHash,
        runId: run?.id, executionId: execution?.id, phase: execution?.controlled?.phase,
        elapsedMs: task.elapsedMs + (task.claim ? Math.max(0, task.claim.heartbeat - task.claim.started) : 0),
        approvedLimits: task.queueApproval ? { maxRunSeconds: task.queueApproval.maxRunSeconds,
          maxRepairCycles: task.queueApproval.maxRepairCycles } : undefined,
        repairs: task.repairs, evidence: run?.evidence ?? [], review: run?.review?.decision,
        outcome: execution?.result?.outcome, effectsUncertain: execution?.result?.effectsUncertain,
        lastScheduleIssue: task.scheduleIssue?.revision === task.revision ? task.scheduleIssue : undefined,
        usage: usage(task), scheduling: operation(task, states, store, held) }
    })
  }
}

function errorCode(error: unknown) {
  const code = (error as { code?: string } | undefined)?.code
  return typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code) ? code : 'FACTORY_ERROR'
}

export async function runScheduler(store: FactoryStore, maxTasks = 20, signal?: AbortSignal, onlyTask?: string) {
  assert(Number.isSafeInteger(maxTasks) && maxTasks >= 1 && maxTasks <= 100,
    'INVALID_INPUT', 'maxTasks must be an integer from 1 through 100.')
  const token = store.startScheduler()
  const controller = new AbortController()
  const cancel = () => controller.abort()
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel, { once: true })
  let leaseFailure: unknown
  const heartbeat = setInterval(() => {
    try { store.renewScheduler(token) } catch (error) { leaseFailure = error; cancel() }
  }, 2000)
  heartbeat.unref()
  const attempted = new Set<string>()
  const actions: { id: string; operation: string; state?: string; error?: string }[] = []
  let reason = 'batch-limit'
  try {
    while (actions.length < maxTasks) {
      if (leaseFailure) throw leaseFailure
      if (controller.signal.aborted || store.renewScheduler(token)) {
        reason = 'stopped'
        break
      }
      const { tasks } = queueReport(store)
      const task = tasks.find(entry => (!onlyTask || entry.id===onlyTask) && !attempted.has(entry.id) &&
        ['quality-recovery-candidate', 'eligible'].includes(entry.scheduling.state))
      if (!task) {
        reason = tasks.some(entry => entry.ownershipHeld) ? 'ownership-held' : 'no-eligible-work'
        break
      }
      attempted.add(task.id)
      const recover = task.scheduling.state === 'quality-recovery-candidate'
      const operation = recover ? 'resume-quality' : 'dispatch'
      try {
        const result = recover
          ? await store.resumeScheduledQuality(task.id, { projectId: task.projectId, runId: task.runId!,
            executionId: task.executionId!, revision: task.revision }, token, controller.signal)
          : await store.runScheduled(task.id, task.revision, token, controller.signal)
        actions.push({ id: task.id, operation, state: result.state })
      } catch (error) {
        const code = errorCode(error)
        const current = store.task(task.id)
        if (!controller.signal.aborted && code !== 'SCHEDULER_STOPPED') {
          store.noteScheduleIssue(token, task.id, current.revision, operation, code)
        }
        actions.push({ id: task.id, operation, error: code, state: current.state })
      }
    }
    if (leaseFailure) throw leaseFailure
    if (controller.signal.aborted || store.renewScheduler(token)) reason = 'stopped'
  } finally {
    clearInterval(heartbeat)
    signal?.removeEventListener('abort', cancel)
    store.finishScheduler(token)
  }
  return { reason, actions, ...queueReport(store) }
}
