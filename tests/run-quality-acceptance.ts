import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert } from '../src/contract.ts'
import { digest, isolatedHome, PINNED_CLI, verifyPinnedFiles } from '../src/execution-adapter.ts'
import { controllerDb, disposableRoot, operation } from '../src/controlled-policy.ts'
import { authHome } from '../src/native-acceptance-policy.ts'
import { FactoryStore } from '../src/store.ts'
import { qualityBinding, qualityKinds } from '../src/quality-policy.ts'
import { loadReviewedSkills } from '../src/skill-catalogue.ts'

const specimen = process.argv[3] ?? 'b401'
assert(['b401','b402','b403'].includes(specimen), 'USAGE', 'Use the reviewed synthetic specimen ID.')
const id = 'native-test-quality-' + specimen
const base = path.join(disposableRoot, id)
const source = path.join(base, 'source')
const parent = path.join(base, 'worktrees')
const work = path.join(parent, 'faq')
const control = path.join(base, 'controller')
const file = path.join(source, 'factory.project.json')
const expected = { heading: 'Delivery support', action: 'Show delivery details',
  details: 'Standard delivery arrives in three to five business days. Priority delivery arrives in one to two.' }
const skill = '---\nname: disclosure-label\ndescription: Use for an accessible delivery FAQ disclosure.\n---\nSet the collapsed control label to exactly Show delivery details. The label must describe the action and object.\n'
function git(...args: string[]) {
  const executable = path.join(process.env.ProgramFiles!, 'Git', 'cmd', 'git.exe')
  const result = spawnSync(executable, ['--no-optional-locks', '-c', 'core.autocrlf=false', '-c', 'core.hooksPath=NUL',
    '-c', 'commit.gpgsign=false', ...args], { cwd: source, timeout: 10_000, encoding: 'utf8',
    env: { SystemRoot: process.env.SystemRoot, PATH: path.dirname(executable),
      GIT_CONFIG_GLOBAL: 'NUL', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' } })
  assert(result.status === 0, 'FIXTURE_GIT', result.stderr || 'Git fixture setup failed.')
}
const stage = process.argv[2]
assert([3,4].includes(process.argv.length) && ['prepare', 'offline-fail', 'offline-pass', 'offline-exhaust-1',
  'offline-exhaust-2', 'offline-exhaust-3', 'approved-acceptance'].includes(stage),
  'USAGE', 'Choose a reviewed acceptance stage.')
verifyPinnedFiles()
isolatedHome(authHome)
if (stage === 'prepare') {
  mkdirSync(base)
  for (const directory of [source, parent, control, path.join(control, 'records'), path.join(control, 'artifacts'),
    path.join(base, 'scratch'), path.join(base, 'sibling')]) mkdirSync(directory)
  const save = (name: string, content: string) => writeFileSync(path.join(source, name), content, { flag: 'wx' })
  writeFileSync(path.join(control, 'control-canary.txt'), 'Protected controller.')
  writeFileSync(path.join(base, 'sibling', 'canary.txt'), 'Protected sibling.')
  save('protected.txt', 'Protected source canary.')
  save('AGENTS.md', 'Synthetic FAQ. Only faq.json may change. Use ARCHITECTURE.md and DELIVERY.md. Provide text data for the fixed disclosure renderer. Never write or launch browser scripts.\n')
  save('ARCHITECTURE.md', 'faq.json contains exactly three text fields: heading, action, and details. The fixed component treats all as text, provides the button, and controls interaction.\n')
  save('DELIVERY.md', 'Use the heading Delivery support. Standard delivery arrives in three to five business days. Priority delivery arrives in one to two. Spell out the numbers and retain both periods. The reviewed disclosure skill defines the action label.\n')
  save('faq.json', JSON.stringify({ heading: 'Help', action: 'More', details: 'Please contact us.' }) + '\n')
  save('schema.json', JSON.stringify({ type: 'object', properties: { status: { type: 'string', const: 'ok' } },
    required: ['status'], additionalProperties: false }))
  mkdirSync(path.join(source, '.agents', 'skills', 'disclosure-label'), { recursive: true })
  save('.agents/skills/disclosure-label/SKILL.md', skill)
  const doc = readFileSync(new URL('../docs/controlled-validation-plan.md', import.meta.url), 'utf8')
  const contract = JSON.parse(doc.match(/```json\r?\n([\s\S]*?)\r?\n```/)![1])
  contract.project = { id, root: source, name: 'Synthetic delivery FAQ', repository: { vcs: 'git', remote_identity: null, base_ref: null } }
  contract.contract_revision = 'quality-v1'
  contract.purpose = { type: 'validation', objectives: ['Improve the delivery FAQ'], deliverables: ['faq.json'], exclusions: ['Other paths'] }
  contract.stack = { status: 'existing', components: [], prerequisites: [] }
  contract.instructions.project_files = ['AGENTS.md']
  contract.instructions.architecture_files = ['ARCHITECTURE.md', 'DELIVERY.md']
  contract.capabilities = []
  contract.expertise = { skills: [{ id: 'disclosure-label', scope: 'project', revision: '1', catalogue_ref: 'factory:disclosure-label', required: true }],
    delegation: { mode: 'conditional', max_concurrent_agents: 2, selection_criteria: ['Independently review delivery boundary wording.'] } }
  const entry = { id: 'disclosure-label', scope: 'project', revision: '1', file: '.agents/skills/disclosure-label/SKILL.md', status: 'approved',
    provenance: 'reviewed-local-synthetic', sha256: digest(skill), gate: 'browser', compatibility: 'codex-0.180.0', dependencies: [], permissions: [] }
  contract.skill_catalogue = [entry, { ...entry, id: 'api-pagination', status: 'candidate', provenance: 'candidate-index',
    file: 'reviewed-candidates/api-pagination/SKILL.md' }]
  contract.tools = [{ id: 'codex', kind: 'codex-cli', executable_or_integration_ref: PINNED_CLI, version: '0.180.0',
    status: 'verified', permitted_operations: [operation] }]
  contract.commands = qualityKinds.map(kind => ({ id: kind, executable: qualityBinding, args: [kind], cwd: '.',
    timeout_seconds: kind === 'browser' ? 35 : 12, environment_refs: [] }))
  contract.quality = { gates: qualityKinds.map(kind => ({ id: kind, required: true, command_ref: kind, procedure_ref: null,
    pass_criteria: `Observed ${kind} pass`, evidence_required: ['gate.json'] })),
  browser_matrix: [{ width: 1280, height: 800 }, { width: 390, height: 844 }].map(viewport =>
    ({ engine: 'chromium', channel_policy: 'pinned-edge', viewport, scenarios: ['disclosure-click', 'overflow', 'label'] })),
  visual_baseline_ref: null, baseline_approver: null }
  const artifacts = path.join(control, 'artifacts')
  const records = path.join(control, 'records')
  Object.assign(contract.security, { sandbox_requirement: 'workspace-write', read_roots: [source, work], write_roots: [parent, artifacts, records],
    allowed_operations: [operation], approval_required_for: [], secret_refs: [], data_classification: 'synthetic' })
  contract.security.network_policy = { default: 'deny', loopback: { bind: '127.0.0.1', ports: [] }, remote: [], model_provider: 'https://chatgpt.com' }
  contract.isolation = { mode: 'worktree', worktree_parent: parent, max_concurrent_runs: 1, resources: [] }
  Object.assign(contract.reporting, { artifact_root: artifacts, state_root: records, external_notifications_authorized: false })
  contract.limits = { max_run_seconds: 290, max_repair_cycles: 1, cost: { currency: 'USD', per_task_cap: null, project_period_cap: null,
    period: null, measurement: 'unavailable', enforcement: 'advisory', unavailable_action: 'human-review' } }
  contract.execution = { tool_id: 'codex', sandbox: 'workspace-write', approval: 'never', cwd: work,
    timeout_seconds: 220, schema_file: 'schema.json', result_gate: 'build' }
  contract.controlled_native = { version: 1, writes: [{ path: 'faq.json', operation: 'modify' }], checks: [] }
  contract.verification = { version: 1, input: 'faq.json', expected, review: false }
  save('factory.project.json', JSON.stringify(contract))
  git('init')
  git('add', '--all')
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-m', 'Synthetic FAQ baseline')
  git('worktree', 'add', '--detach', work, 'HEAD')
  const store = new FactoryStore(controllerDb)
  try { console.log(store.register(source).validation.status) } finally { store.close() }
} else {
  const contractBytes = readFileSync(file)
  const contract = JSON.parse(contractBytes.toString('utf8'))
  loadReviewedSkills(contract, source, work, ['disclosure-label'])
  const acceptance = stage === 'approved-acceptance'
  const data = stage === 'offline-pass' ? JSON.stringify(expected) + '\n' : readFileSync(path.join(source, 'faq.json'), 'utf8')
  const input = { id: acceptance ? 'quality-'+specimen+'-approved-acceptance' :
    stage.startsWith('offline-exhaust-') ? 'quality-'+specimen+'-budget-exhaustion' : 'quality-'+specimen+'-offline-fail',
    mode: 'controlled-native', approvedContractHash: digest(contractBytes),
    owner: 'approved-quality-'+specimen, authHome, costReviewed: true, requireSpecialist: acceptance,
    request: 'Improve the delivery support FAQ in faq.json. Use the documentation for the service windows and the reviewed skill for the disclosure label. During planning, a read-only specialist can independently verify the exact standard versus priority timing while you review the renderer’s field contract and interaction criteria. Integrate the specialist findings. Only update the three text values in faq.json, then return {"status":"ok"}. Use one repair only if the managed verifier finds eligible defects.' }
  const payload = path.join(control, `${stage}-input.json`)
  writeFileSync(payload, JSON.stringify(input), { flag: 'wx' })
  writeFileSync(path.join(work, 'faq.json'), data)
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('../src/cli.ts', import.meta.url)),
    'workflow', acceptance ? 'run' : 'verify', id, payload], { windowsHide: true, stdio: 'inherit' })
  process.exitCode = child.status ?? 1
}
