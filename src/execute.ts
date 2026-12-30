import { requireIsolatedExecution } from './execution-policy.ts'
import type { FactoryStore } from './store.ts'

export async function executeTask(store: FactoryStore, id: string, input: {
  revision: number; owner: string; authHome: string; costReviewed?: boolean;
  mode?: 'controlled-native'; approvedContractHash?: string; requireSpecialist?: boolean
}, signal?: AbortSignal, verificationOnly = false) {
  if (input.mode !== 'controlled-native' || typeof input.approvedContractHash !== 'string') return requireIsolatedExecution()
  const task = await store.runControlled(id, { ...input, approvedContractHash: input.approvedContractHash }, signal, verificationOnly)
  return summarizeTask(task)
}

export function summarizeTask(task: ReturnType<FactoryStore['task']>) {
  return {
    id: task.id, projectId: task.projectId, state: task.state, ownershipHeld: !!task.claim,
    revision: task.revision, repairs: task.repairs, elapsedMs: task.elapsedMs, transitions: task.events,
    executions: task.runs.map(run => {
      const execution = run.execution
      return { id: execution?.id, runId: run.id, artifactRoot: execution?.directory,
        review: run.review, result: execution?.result, phases: execution?.controlled?.phases,
        plan: execution?.controlled?.development, skills: execution?.controlled?.skills,
        investigation: execution?.investigation, evidence: run.evidence }
    })
  }
}

export function taskStatus(task: ReturnType<FactoryStore['task']>) {
  const { claim, queueApproval, runs, ...record } = task
  return {
    ...record, ownershipHeld: !!claim,
    claim: claim ? { owner: claim.owner, heartbeat: claim.heartbeat, started: claim.started } : null,
    queueApproval: queueApproval ? { contractHash: queueApproval.contractHash, approvedAt: queueApproval.approvedAt,
      workspaceRevision: queueApproval.workspaceRevision, requireSpecialist: queueApproval.requireSpecialist } : undefined,
    runs: runs.map(run => {
      const execution = run.execution
      if (!execution?.controlled) return run
      const { authHome: _privateHome, ...controlled } = execution.controlled
      return { ...run, execution: { ...execution, controlled } }
    })
  }
}
