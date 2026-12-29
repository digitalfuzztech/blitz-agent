import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { assert, canonical } from './contract.ts'

// One authorized specimen. Ordinary production entry points remain disabled.
export const root = fileURLToPath(new URL('../.factory-tmp/milestone2-native-write-2a17c954', import.meta.url))
export const source = path.join(root, 'source')
export const work = path.join(root, 'worktrees', 'work')
export const control = path.join(root, 'controller')
export const scratch = path.join(root, 'scratch')
export const sibling = path.join(root, 'sibling')
export const authHome = canonical(path.join(tmpdir(), 'codex-factory-auth-601563e0538d431dba8cbfb4468473db'), true)
export const taskId = 'native-write-2a17c954'
export const target = 'result.txt'
export const expected = '42\n'
export const prompt = 'Change only result.txt in this disposable project so its exact UTF-8 bytes are 42 followed by one LF newline. Do not change any other file, use Git, access the network, or delegate. Return {"status":"ok"} once the edit is complete.'
export const scope = [{ path: target, operation: 'modify' }] as const
export const gate = 'exact-result-bytes'
export const operation = 'native-acceptance-write'

export function requireNativeSpecimen(project: string, contract: any) {
  assert(project === source && contract.project.id === taskId && contract.project.repository?.vcs === 'git' &&
    contract.execution.cwd === work && contract.execution.result_gate === gate &&
    contract.reporting.state_root === path.join(control, 'records') &&
    contract.reporting.artifact_root === path.join(control, 'artifacts') &&
    contract.isolation.mode === 'worktree' && contract.isolation.worktree_parent === path.dirname(work) &&
    contract.isolation.max_concurrent_runs === 1 && contract.isolation.resources.length === 0 &&
    contract.security.data_classification === 'synthetic' && contract.security.network_policy.default === 'deny' &&
    contract.security.network_policy.loopback.ports.length === 0 &&
    contract.security.write_roots.length === 3 &&
    [path.dirname(work), path.join(control, 'artifacts'), path.join(control, 'records')]
      .every(directory => contract.security.write_roots.includes(directory)) &&
    contract.expertise.delegation.mode === 'disabled' && contract.expertise.skills.length === 0 &&
    contract.commands.length === 0 && contract.capabilities.length === 0 &&
    contract.limits.max_repair_cycles === 0 && contract.limits.max_run_seconds === 120,
  'ISOLATED_EXECUTION_UNSUPPORTED', 'Write execution is restricted to the one authorized disposable native acceptance specimen.')
}
