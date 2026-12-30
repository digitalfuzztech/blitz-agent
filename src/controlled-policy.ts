import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, canonical } from './contract.ts'
import { qualityPolicy } from './quality-policy.ts'
import { loadReviewedSkills } from './skill-catalogue.ts'
import { localInputs } from './local-development.ts'

export const operation = 'controlled-native-write'
export const disposableRoot = fileURLToPath(new URL('../.factory-tmp/', import.meta.url))
export const controllerDb = fileURLToPath(new URL('../.factory-state/', import.meta.url))

export function controlledLayout(source: string, contract: any) {
  const base = path.dirname(source)
  const control = path.join(base, 'controller')
  const scratch = path.join(base, 'scratch')
  const sibling = path.join(base, 'sibling')
  const parent = path.join(base, 'worktrees')
  const work = contract.execution.cwd as string
  const policy = contract.controlled_native
  const local=contract.verification?.version===3
  assert(path.dirname(base) === path.resolve(disposableRoot) &&
    (local ? /^native-local-[a-z0-9-]{4,40}$/ : /^native-test-[a-z0-9-]{4,40}$/).test(path.basename(base)) &&
    source === path.join(base, 'source') && path.dirname(work) === parent && /^[a-z0-9-]{1,40}$/.test(path.basename(work)) &&
    [base, source, control, scratch, sibling, parent, work].every(dir => canonical(dir) === dir) &&
    contract.project.repository?.vcs === 'git' && contract.project.repository.remote_identity === null &&
    contract.isolation.mode === 'worktree' && contract.isolation.worktree_parent === parent &&
    contract.isolation.max_concurrent_runs === 1 && contract.isolation.resources.length === 0 &&
    contract.reporting.state_root === path.join(control, 'records') &&
    contract.reporting.artifact_root === path.join(control, 'artifacts') &&
    contract.security.data_classification === (local?'trusted-local':'synthetic') && contract.security.network_policy.loopback.ports.length === 0 &&
    JSON.stringify([...contract.security.write_roots].sort()) ===
      JSON.stringify([parent, contract.reporting.state_root, contract.reporting.artifact_root].sort()) &&
    (contract.verification || contract.commands.length === 0) && contract.tools.length === 1 && contract.limits.max_repair_cycles <= 1 &&
    contract.limits.max_run_seconds <= (local?3600:300) && !contract.reporting.external_notifications_authorized &&
    ['disabled', 'conditional'].includes(contract.expertise.delegation.mode) &&
    contract.expertise.delegation.max_concurrent_agents <= 2 &&
    (contract.skill_catalogue || !contract.expertise.skills.some((skill: any) => skill.required)),
    'ISOLATED_EXECUTION_UNSUPPORTED', 'Controlled native writes require an approved synthetic local worktree and bounded contract.')
  if (local) {
    assert(policy.writes.length===0 && policy.checks.length===0 && qualityPolicy(contract).length>0,
      'QUALITY_BINDING','Local projects require reviewed command gates and separate directory scope.')
    const writeDirectories=localInputs(contract,source,work)
    if (contract.skill_catalogue) loadReviewedSkills(contract, source, work,
      contract.expertise.skills.filter((skill:any)=>skill.required).map((skill:any)=>skill.id))
    return {base,source,work,control,scratch,sibling,writeDirectories,targetPaths:[] as string[]}
  }
  const targetPaths = policy.writes.map((entry: any) => entry.path as string)
  assert(targetPaths.length > 0 && targetPaths.length <= 8 && new Set(targetPaths.map(file => file.toLowerCase())).size === targetPaths.length &&
    targetPaths.every(file => /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(file) &&
      !['factory.project.json', 'protected.txt', 'diagnostic.cjs'].includes(file.toLowerCase()) &&
      !contract.instructions.project_files.includes(file) && !contract.instructions.architecture_files.includes(file) &&
      file !== contract.execution.schema_file && existsSync(path.join(work, file)) &&
      canonical(path.join(work, file)) === path.join(work, file)),
    'WRITE_SCOPE', 'Approve existing ordinary worktree files, excluding instructions, metadata and protected files.')
  const gates = contract.quality.gates.filter((gate: any) => gate.required)
  const commandGates = qualityPolicy(contract)
  const hashGates = gates.filter((gate: any) => gate.command_ref === null)
  const qualityInputs = contract.verification?.version === 2 ? Object.values(contract.verification.files) : [contract.verification?.input]
  assert(policy.checks.length === hashGates.length && new Set(policy.checks.map((item: any) => item.gate)).size === hashGates.length &&
    policy.checks.every((item: any) => targetPaths.includes(item.path) && /^[0-9a-f]{64}$/.test(item.sha256) &&
      hashGates.some((gate: any) => gate.id === item.gate)) &&
    targetPaths.every(file => policy.checks.some((item: any) => item.path === file) ||
      (qualityInputs.includes(file) && commandGates.some(gate => gate.required))) &&
    contract.execution.result_gate !== null, 'EXECUTION_GATES', 'Every approved edit needs a deterministic SHA-256 gate.')
  if (contract.skill_catalogue) loadReviewedSkills(contract, source, work,
    contract.expertise.skills.filter((skill: any) => skill.required).map((skill: any) => skill.id))
  return { base, source, work, control, scratch, sibling, targetPaths, writeDirectories:[] as string[] }
}
