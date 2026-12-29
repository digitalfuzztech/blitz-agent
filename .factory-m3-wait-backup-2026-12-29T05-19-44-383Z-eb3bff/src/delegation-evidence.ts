// Wire format for native Codex exec rust-v0.180.0 collaboration items.
export function delegationEvidence(limit: 0 | 1) {
  const open = new Map<string, string>()
  const seen = new Set<string>()
  let specialist: string | undefined
  let finished = false
  const id = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value)

  return {
    accept(event: any, parent: string | null) {
      const item = event.item
      const tool = item.tool
      const receivers = item.receiver_thread_ids
      // The v2 wait tool may not take a receiver argument. A status map
      // identifying the exact sole child is still required for completion.
      const waitWithoutReceiver = tool === 'wait' && Array.isArray(receivers) && receivers.length === 0
      const states = item.agents_states
      const stateIds = states && typeof states === 'object' && !Array.isArray(states) ? Object.keys(states) : []
      if (!limit || !parent || item.sender_thread_id !== parent ||
        !['spawn_agent', 'wait', 'close_agent'].includes(tool) ||
        typeof item.id !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(item.id) || !Array.isArray(receivers) ||
        receivers.length > 1 || receivers.some((receiver: unknown) => !id(receiver) || receiver === parent)) return false
      if (stateIds.some(key => !id(key) || (specialist ? key !== specialist : !receivers?.includes(key)))) return false
      if (event.type === 'item.started') {
        if (seen.has(item.id) || open.size || item.status !== 'in_progress' ||
          (tool === 'spawn_agent' ? !!specialist : !specialist || (!waitWithoutReceiver && receivers[0] !== specialist)) ||
          (tool === 'close_agent' && !finished)) return false
        seen.add(item.id)
        open.set(item.id, tool)
        return true
      }
      if (event.type !== 'item.completed' || open.get(item.id) !== tool ||
        item.status !== 'completed' || (!waitWithoutReceiver && receivers.length !== 1)) return false
      open.delete(item.id)
      if (tool === 'spawn_agent') {
        if (specialist) return false
        specialist = receivers[0]
      } else {
        if (!waitWithoutReceiver && receivers[0] !== specialist) return false
        if (tool === 'wait' && item.agents_states?.[specialist!]?.status === 'completed') finished = true
        const status = item.agents_states?.[specialist!]?.status
        if (tool === 'wait' && !['pending_init', 'running', 'completed'].includes(status)) return false
      }
      return true
    },
    summary() { return { spawned: Number(!!specialist), completed: Number(finished), pending: open.size } }
  }
}

// A persisted controller observation, not worker JSON, is the recovery anchor.
// Both diagnostics and the last (only) planning phase must be recorded.
// No write phase or unobserved process can qualify. This does not certify the specialist.
export function stoppedReadOnlyPlan(phases: { id: string; phase: string; result: unknown }[], phaseId?: string) {
  if (phases.length !== 3 || phases[0].phase !== 'diagnostic-read' ||
      phases[1].phase !== 'diagnostic-write' || phases[2].phase !== 'plan' ||
      phases[2].id !== phaseId || new Set(phases.map(p => p.id)).size !== 3) return false
  const [read, write, plan] = phases.map(p => p.result as any)
  const diagnosticsPassed = [read, write].every(r => r?.passed === true &&
    r.unchanged === true && r.trusted === true && r.supervisorExit === 0 && r.receipt?.activeProcesses === 0 &&
    r.receipt.exitCode === 0 && r.receipt.terminated === false)
  return diagnosticsPassed && plan?.trusted === true && plan.unchanged === true &&
    plan.supervisorExit === 0 && plan.exitCode === 0 && plan.signal === null &&
    plan.overflow === false && plan.malformed === false && plan.terminalCompleted === true &&
    plan.finalMatchesEvent === true && plan.outputState === 'valid' &&
    ['unexpected-events', 'completed'].includes(plan.outcome) &&
    plan.identity?.executionId === phaseId
}
