// Wire format for native Codex exec rust-v0.180.0 collaboration items.
export function delegationEvidence(limit: 0 | 1, requireIdentifiedStatus = false) {
  const open = new Map<string, { tool: string; receiver?: string }>()
  const seen = new Set<string>()
  let specialist: string | undefined
  let finished = false
  let activity: { id: string; waitId: string | null; paired: boolean; completed: boolean } | null = null
  const activeWait = () => [...open].find(([, call]) => call.tool === 'wait')?.[0] ?? null
  const id = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value)

  return {
    // v0.180.0 projects V2 completion activity without its child ID.
    // Correlate a paired completed activity to the current wait ONLY after
    // one identified child has been spawned. Standalone activity remains
    // metadata and cannot certify completion on its own.
    acceptActivity(event: any) {
      const item = event.item
      if (!limit || !specialist || item?.kind !== 'completed' ||
          typeof item.id !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(item.id)) return false
      if (event.type === 'item.started') {
        if (activity || seen.has(item.id)) return false
        seen.add(item.id)
        activity = { id: item.id, waitId: activeWait(), paired: true, completed: false }
        return true
      }
      if (event.type !== 'item.completed') return false
      if (!activity) {
        if (seen.has(item.id)) return false
        seen.add(item.id)
        activity = { id: item.id, waitId: null, paired: false, completed: true }
        return true
      }
      if (activity.completed || activity.id !== item.id || activity.waitId !== activeWait()) return false
      activity.completed = true
      return true
    },
    hasOpenActivity() { return activity !== null && !activity.completed },
    accept(event: any, parent: string | null) {
      const item = event.item
      const tool = item.tool
      const receivers = item.receiver_thread_ids
      // V2 may use an untargeted wait with no status map, while reporting
      // the child lifecycle through a separate completion activity.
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
        open.set(item.id, { tool, receiver: receivers[0] })
        return true
      }
      const started = open.get(item.id)
      if (event.type !== 'item.completed' || started?.tool !== tool ||
        item.status !== 'completed' || (!waitWithoutReceiver && receivers.length !== 1)) return false
      if (requireIdentifiedStatus && tool !== 'spawn_agent' && started.receiver !== receivers[0]) return false
      if (requireIdentifiedStatus && tool === 'spawn_agent' && started.receiver && started.receiver !== receivers[0]) return false
      open.delete(item.id)
      if (tool === 'spawn_agent') {
        if (specialist) return false
        specialist = receivers[0]
      } else {
        if (!waitWithoutReceiver && receivers[0] !== specialist) return false
        const status = item.agents_states?.[specialist!]?.status
        if (tool === 'wait') {
          // The V2 wait record may only be analytics. Require both an actual
          // paired completion INSIDE this wait and an empty status map; an
          // explicit failed/running state must not be overridden by activity.
          const targetedCompletion = status === 'completed' && (!requireIdentifiedStatus ||
            started.receiver === specialist && receivers[0] === specialist)
          // Kept for the already recorded historical protocol fixtures. Live
          // decisions require the identified V1 status path.
          const v2Completed = !requireIdentifiedStatus && states !== null && typeof states === 'object' && !Array.isArray(states) &&
            stateIds.length === 0 && activity?.paired === true &&
            activity.completed && activity.waitId === item.id
          if (targetedCompletion || v2Completed) finished = true
          else if (requireIdentifiedStatus && waitWithoutReceiver && stateIds.length === 0 &&
            states !== null && typeof states === 'object' && !Array.isArray(states)) return true
          else if (requireIdentifiedStatus && (status === 'completed' || finished)) return false
          else if (!['pending_init', 'running'].includes(status)) return false
        }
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
