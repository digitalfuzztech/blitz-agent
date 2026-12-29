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
      if (!limit || !parent || item.sender_thread_id !== parent ||
        !['spawn_agent', 'wait', 'close_agent'].includes(tool) ||
        typeof item.id !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(item.id) || !Array.isArray(receivers) ||
        receivers.length > 1 || receivers.some((receiver: unknown) => !id(receiver) || receiver === parent)) return false
      if (event.type === 'item.started') {
        if (seen.has(item.id) || open.size || item.status !== 'in_progress' ||
          (tool === 'spawn_agent' ? !!specialist : !specialist || receivers[0] !== specialist) ||
          (tool === 'close_agent' && !finished)) return false
        seen.add(item.id)
        open.set(item.id, tool)
        return true
      }
      if (event.type !== 'item.completed' || open.get(item.id) !== tool ||
        item.status !== 'completed' || receivers.length !== 1) return false
      open.delete(item.id)
      if (tool === 'spawn_agent') {
        if (specialist) return false
        specialist = receivers[0]
      } else {
        if (receivers[0] !== specialist) return false
        if (tool === 'wait' && item.agents_states?.[specialist!]?.status === 'completed') finished = true
        const status = item.agents_states?.[specialist!]?.status
        if (tool === 'wait' && !['pending_init', 'running', 'completed'].includes(status)) return false
      }
      return true
    },
    summary() { return { spawned: Number(!!specialist), completed: Number(finished), pending: open.size } }
  }
}
