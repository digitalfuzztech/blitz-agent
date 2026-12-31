import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, statSync, lstatSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { assert, canonical, contains, identifier, loadContract, overlaps } from './contract.ts'
import { executionConfiguration } from './execution-readiness.ts'
import { artifactBytes, assess, digest, directoryIdentity, isolatedHome, PINNED_VERSION, readTermination } from './execution-adapter.ts'
import { requireIsolatedExecution } from './execution-policy.ts'
import type { Capture } from './execution-adapter.ts'
import { isDeepStrictEqual } from 'node:util'
import { checkSchema } from './schema.ts'
import * as native from './native-acceptance-policy.ts'
import { trustedNativeCapture } from './native-supervisor.ts'
import { exactBytesGate, manifest, verifyEffects, writeVerificationPassed } from './workspace-effects.ts'
import type { Manifest } from './workspace-effects.ts'
import * as controlled from './controlled-policy.ts'
import { developmentPlanSchema, validateDevelopmentPlan, workItemInstruction } from './development-plan.ts'
import { superviseControlled, superviseQuality } from './native-supervisor.ts'
import { qualityDecision, qualityPolicy, staticBudget } from './quality-policy.ts'
import { qualityEvidence } from './quality-evidence.ts'
import { catalogue, loadReviewedSkills } from './skill-catalogue.ts'
import { stoppedReadOnlyPlan } from './delegation-evidence.ts'
import { assertB403RecoveryState, b403Task, b403Project, b403Writer, b403Plan, validateB403WriterHandoff, recoveryBudget } from './quality-recovery.ts'
import { snapshot, sameWorkspace, equivalentSource, indexDrift, legacyB401Identity, reviewLegacyIndex } from './git-index-evidence.ts'
import type { WorkspaceSnapshot } from './git-index-evidence.ts'
import { durableQuality, supportedQualityPhase, writerEvidence } from './managed-checkpoint.ts'
import { packageBrowserFor, packageBuildEvidence, packageRoot } from './package-development.ts'
import type { ManagedIdentity, QualityObservation, ReviewCheckpoint, WriterCheckpoint } from './managed-checkpoint.ts'
import { acquireLease, leaseStatus, ownLease, releaseLease, renewLease, stopLease } from './scheduler-lease.ts'
import { verifyQualityInput, staticWriterPolicy } from './static-application.ts'
import { directoryEffects, localCommand, localOperation, usesLocalPlanning } from './local-development.ts'
import { reviewedWriterTimeout, verifyEarlyWriterExit } from './writer-timeout-review.ts'

const terminal = new Set(['succeeded', 'failed', 'cancelled'])
const active = new Set(['running', 'verifying', 'repairing'])
const edges: Record<string, string[]> = {
  queued: ['ready', 'blocked', 'failed', 'cancelled'],
  ready: ['blocked', 'failed', 'cancelled'],
  running: ['verifying', 'blocked', 'failed', 'cancelled'],
  verifying: ['repairing', 'awaiting_review', 'succeeded', 'blocked', 'failed', 'cancelled'],
  repairing: ['running', 'verifying', 'blocked', 'failed', 'cancelled'],
  awaiting_review: ['succeeded', 'blocked', 'failed', 'cancelled'],
  blocked: ['ready', 'failed', 'cancelled'],
  failed: ['queued'],
  cancelled: ['queued'],
  succeeded: []
}

type Project = { id: string; root: string; roots: string[]; removed: boolean; executionPaths?: unknown }
type Evidence = { gate: string; passed: boolean; artifact: string }
type Claim = { owner: string; token: string; heartbeat: number; started: number; authHome?: string }
type QueueApproval = {
  contractHash: string; workspaceRevision: string; approvedAt: string; owner: string; authHome: string
  approvedContentsHash?: string
  authIdentity: string; costReviewed: boolean; requireSpecialist: boolean
  maxRunSeconds: number; maxRepairCycles: number
  verificationOnly?: boolean
}
type Run = { id: string; owner: string; startedAt: string; endedAt?: string; outcome?: string;
  review?: ManagedIdentity & { taskId: string; reviewer: string; decision: 'approve' | 'reject'; reason: string;
    at: string; snapshotHash: string }
  evidence: Evidence[]; evidenceStart: number; execution?: {
    id: string; directory: string; contractHash: string; contractRevision: string; schemaHash: string;
    workspaceRevision: string | null; workspaceContentsHash?: string; cliVersion: string;
    identity?: {executionId: string; pid: number; created: string};
    result?: Record<string, unknown>; investigation?: string; stdoutBytes?: number; directoryIdentity?: string;
    repairReserved?: boolean; fixturePhase?: 'prepared' | 'launch-intent'
    initial?: WorkspaceSnapshot
    controlled?: { authHome: string; specialists: 0 | 1; requireSpecialist: boolean; phase?: string; phaseId?: string;
      phaseIdentity?: string; phases: { id: string; phase: string; result: unknown }[];
      qualityGate?: string; skills?: unknown[]; qualityRecovery?: { previousStarted: number; previousHeartbeat: number; activeMsCharged: number; resumedAt: number; verificationHash: string; priorInvestigation: string };
      writerCheckpoint?: WriterCheckpoint; reviewCheckpoint?: ReviewCheckpoint; stoppedWriterReceipt?: NonNullable<Capture['receipt']>;
      qualityContinuations?: { previousHeartbeat: number; chargedMs: number; resumedAt: number }[];
      development?: ReturnType<typeof validateDevelopmentPlan> }
  } }
type Task = {
  id: string; projectId: string; request: string; acceptance: string[]; dependencies: string[]
  state: string; revision: number; createdAt: string; updatedAt: string
  contractHash: string | null; claim: Claim | null; repairs: number; elapsedMs: number
  runs: Run[]; events: Array<{ from: string | null; to: string; at: string; reason: string; runId: string | null }>
  queueApproval?: QueueApproval
  scheduleIssue?: { revision: number; at: string; operation: string; code: string }
}

type TaskInput = { id?: string; projectId: string; request: string; acceptance: string[]; dependencies?: string[] }
type ControlledInput = { revision: number; owner: string; authHome: string; costReviewed?: boolean;
  approvedContractHash: string; requireSpecialist?: boolean }

function nonempty(value: unknown): asserts value is string {
  assert(typeof value === 'string' && value.trim(), 'INVALID_INPUT', 'Expected a nonempty string.')
}

function arrayOfStrings(value: unknown): asserts value is string[] {
  assert(Array.isArray(value) && value.every(item => typeof item === 'string' && item.trim()),
    'INVALID_INPUT', 'Expected an array of nonempty strings.')
}

export class FactoryStore {
  // Only fixture preparations created by this store instance can be abandoned.
  // This capability is deliberately not reconstructed after a restart.
  #fixturePreparations = new Set<string>()
  readonly db: DatabaseSync
  readonly directory: string
  readonly now: () => number

  constructor(directory: string, now = Date.now, options: {readOnly?:boolean} = {}) {
    this.now = now
    const absolute = path.resolve(directory)
    const requested = path.join(canonical(path.dirname(absolute), true), path.basename(absolute))
    const resolved = canonical(requested, true)
    assert(contains(requested, resolved) && contains(resolved, requested), 'UNSAFE_STATE_PATH',
      'Factory state directory must not redirect to another location.')
    if(!options.readOnly) mkdirSync(requested, { recursive: true })
    else assert(existsSync(path.join(requested,'factory.sqlite')),'STATE_NOT_INITIALIZED',
      'Onboard or register a project to initialize the factory registry.')
    this.directory = canonical(requested)
    const file = path.join(this.directory, 'factory.sqlite')
    for (const name of ['factory.sqlite', 'factory.sqlite-journal', 'factory.sqlite-wal', 'factory.sqlite-shm']) {
      try {
        const info = lstatSync(path.join(this.directory, name))
        assert(info.isFile() && !info.isSymbolicLink() && info.nlink === 1,
          'UNSAFE_STATE_PATH', 'Factory database and sidecars must be ordinary, unlinked files.')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    this.db = new DatabaseSync(file,{readOnly:options.readOnly===true})
    try {
      this.db.exec('PRAGMA busy_timeout = 5000')
      if(options.readOnly) {
        assert(this.db.prepare('PRAGMA user_version').get()?.user_version===1,
          'STATE_VERSION','Initialize the registry with an operator write command before inspecting it.')
        return
      }
      this.db.exec('PRAGMA synchronous = FULL')
      this.transaction(() => {
        const { user_version } = this.db.prepare('PRAGMA user_version').get()!
        assert(user_version === 0 || user_version === 1, 'STATE_VERSION', 'Unsupported factory database version.')
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE UNIQUE INDEX IF NOT EXISTS one_claim_per_project
            ON tasks(json_extract(data, '$.projectId'))
            WHERE json_type(data, '$.claim') = 'object';
          CREATE UNIQUE INDEX IF NOT EXISTS one_claim_per_auth_home
            ON tasks(json_extract(data, '$.claim.authHome'))
            WHERE json_type(data, '$.claim.authHome') = 'text';
          PRAGMA user_version = 1;
        `)
      })
    } catch (error) {
      this.db.close()
      throw error
    }
  }

  close() { this.db.close() }

  private transaction<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = operation()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private rows(table: 'projects' | 'tasks'): string[] {
    return this.db.prepare(`SELECT data FROM ${table} ORDER BY id`).all().map(row => String(row.data))
  }

  listProjects(): Project[] {
    return this.rows('projects').map(data => JSON.parse(data)).filter(project => !project.removed)
  }

  register(rootInput: string, requestedId?: string) {
    nonempty(rootInput)
    const root = canonical(path.resolve(rootInput))
    assert(statSync(root).isDirectory(), 'INVALID_ROOT', 'Project root must be a directory.')
    assert(path.dirname(root) !== root && !overlaps(this.directory, root), 'UNSAFE_PATH',
      'Project root must be separate from factory storage and cannot be a volume root.')
    return this.transaction(() => {
      const existing = this.rows('projects').map(data => JSON.parse(data) as Project)
      for (const other of existing) {
        if (other.removed) continue
        assert(!other.roots.some(value => overlaps(root, value)), 'ROOT_CONFLICT',
          `Root overlaps registered project or its declared paths: ${other.id}`)
      }
      const validation = loadContract(root)
      assert(validation.status !== 'invalid', 'INVALID_CONTRACT', validation.errors.join('\n'))
      const prior = existing.find(project => project.removed &&
        contains(project.root, root) && contains(root, project.root))
      const id = requestedId ?? validation.contract?.project.id ?? prior?.id ?? randomUUID()
      identifier(id)
      assert(!validation.contract || validation.contract.project.id === id,
        'ID_MISMATCH', 'Requested ID differs from contract project.id.')
      assert(!prior || prior.id === id, 'ID_MISMATCH',
        `An archived registration reserves ID ${prior?.id} for this root.`)
      const archived = existing.find(project => project.id === id)
      assert(!archived || archived.removed && contains(archived.root, root) && contains(root, archived.root),
        'DUPLICATE_PROJECT', `Project ID already reserved: ${id}`)
      const project = { id, root, roots: [root, ...validation.roots ?? []], removed: false }
      if (validation.contract?.execution) Object.assign(project, {
        executionPaths: executionConfiguration(root, validation.contract).snapshot
      })
      this.checkProjectPaths(project, existing)
      this.db.prepare('INSERT INTO projects VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data')
        .run(id, JSON.stringify(project))
      return { ...project, validation, executionSupport: 'isolated-execution-unsupported' as const }
    })
  }

  private checkProjectPaths(project: Project, existing: Project[]) {
    for (const root of project.roots) {
      assert(!overlaps(root, this.directory), 'ROOT_CONFLICT', 'Declared path overlaps factory storage.')
      for (const other of existing) {
        if (!other.removed && other.id !== project.id) {
          assert(!other.roots.some(value => overlaps(root, value)), 'ROOT_CONFLICT',
            `Declared path overlaps project ${other.id}: ${root}`)
        }
      }
    }
  }

  private project(id: string): Project {
    identifier(id)
    const row = this.db.prepare('SELECT data FROM projects WHERE id=?').get(id)
    const project = row && JSON.parse(String(row.data))
    assert(project && !project.removed, 'PROJECT_NOT_FOUND', `No registered project: ${id}`)
    return project
  }

  lookup(id: string) {
    const project = this.project(id)
    const resolved = canonical(project.root)
    assert(contains(resolved, project.root) && contains(project.root, resolved), 'ROOT_CHANGED',
      'Project root now resolves to another location. Inspect it before continuing.')
    const validation = loadContract(resolved)
    if (validation.contract?.project?.id && validation.contract.project.id !== id) {
      validation.errors.push('Contract project ID differs from registered ID.')
      validation.status = 'invalid'
    }
    if (validation.status !== 'invalid') {
      try {
        this.checkProjectPaths({ ...project, roots: [resolved, ...validation.roots ?? []] }, this.listProjects())
      } catch (error) {
        validation.errors.push((error as Error).message)
        validation.status = 'invalid'
      }
    }
    return { ...project, validation, executionSupport: 'isolated-execution-unsupported' as const }
  }

  remove(id: string) {
    return this.transaction(() => {
      const project = this.project(id)
      assert(!this.listTasks(id).some(task => !terminal.has(task.state)), 'PROJECT_HAS_TASKS',
        'Resolve nonterminal tasks before removing the registration.')
      project.removed = true
      this.db.prepare('UPDATE projects SET data=? WHERE id=?').run(JSON.stringify(project), id)
      return { id, removed: true }
    })
  }

  listTasks(projectId?: string): Task[] {
    return this.rows('tasks').map(data => JSON.parse(data)).filter(task => !projectId || task.projectId === projectId)
  }

  task(id: string): Task {
    identifier(id)
    const row = this.db.prepare('SELECT data FROM tasks WHERE id=?').get(id)
    assert(row, 'TASK_NOT_FOUND', `No task: ${id}`)
    return JSON.parse(String(row.data))
  }

  createTask(input: TaskInput) {
    return this.transaction(() => this.insertTask(input))
  }

  private insertTask(input: TaskInput) {
    const { id = randomUUID(), projectId, request, acceptance, dependencies = [] } = input
    identifier(id)
    nonempty(request)
    arrayOfStrings(acceptance)
    arrayOfStrings(dependencies)
    assert(acceptance.length, 'INVALID_INPUT', 'Provide at least one acceptance criterion.')
    assert(!dependencies.includes(id) && new Set(dependencies).size === dependencies.length,
      'INVALID_DEPENDENCY', 'Dependencies must be unique and cannot include the task itself.')
    this.project(projectId)
    assert(!this.db.prepare('SELECT id FROM tasks WHERE id=?').get(id), 'DUPLICATE_TASK', `Task already exists: ${id}`)
    for (const dependency of dependencies) assert(this.task(dependency).projectId === projectId,
      'INVALID_DEPENDENCY', 'Cross-project dependencies require an approved interface.')
    const at = new Date(this.now()).toISOString()
    const task: Task = { id, projectId, request, acceptance, dependencies, state: 'queued', revision: 0,
      createdAt: at, updatedAt: at, claim: null, contractHash: null, repairs: 0, elapsedMs: 0, runs: [],
      events: [{ from: null, to: 'queued', at, reason: 'created', runId: null }] }
    this.db.prepare('INSERT INTO tasks VALUES (?, ?)').run(id, JSON.stringify(task))
    return task
  }

  enqueueTask(projectId: string, input: Omit<ControlledInput, 'revision'> & {
    id: string; request: string; dependencies?: string[]; mode: 'controlled-native'; verificationOnly?: boolean
    approvedContentsHash?: string; approvedAuthIdentity?: string
  }) {
    this.schedulerBoundary()
    identifier(input.id)
    nonempty(input.owner)
    nonempty(input.request)
    assert(input.mode === 'controlled-native' && input.owner.length <= 120 && input.request.length <= 6000 &&
      (input.requireSpecialist === undefined || typeof input.requireSpecialist === 'boolean') &&
      (input.costReviewed === undefined || typeof input.costReviewed === 'boolean'),
    'NATIVE_APPROVAL', 'Enqueue an approved controlled-native task with a stable ID and bounded inputs.')
    return this.transaction(() => {
      const { validation } = this.lookup(projectId)
      const contract = validation.contract
      assert(input.verificationOnly===undefined || typeof input.verificationOnly==='boolean' &&
        contract?.verification?.version===3 && input.requireSpecialist!==true,
      'NATIVE_APPROVAL','Queued non-model verification uses a reviewed local project.')
      assert(validation.status === 'valid' && contract?.controlled_native && validation.hash === input.approvedContractHash,
        'NATIVE_APPROVAL', 'Approve the exact valid synthetic project contract before enqueueing.')
      assert(input.verificationOnly===true || contract.verification?.browser_required!==true || contract.verification?.package_browser,
        'BROWSER_BINDING', 'This package project needs a verified application browser binding before managed development.')
      assert(!contract.verification?.package_browser || contract.verification.package_browser_host===true,
        'BROWSER_APPROVAL', 'Approve the host browser boundary for this trusted project before queueing.')
      this.scheduledCost(contract, input.costReviewed === true)
      assert(!input.requireSpecialist || (contract.expertise.delegation.mode === 'conditional' &&
        contract.expertise.delegation.max_concurrent_agents === 2), 'NATIVE_APPROVAL', 'The contract does not authorize a specialist.')
      const task = this.insertTask({ id: input.id, projectId, request: input.request, dependencies: input.dependencies,
        acceptance: [`structured-output:${contract.execution.result_gate}`] })
      const { plan, home } = this.executionPreflight(task.id, input.authHome)
      assert([controlled.operation,localOperation].includes(plan.policy) && plan.revision, 'NATIVE_APPROVAL', 'The approved revision and managed layout are required.')
      const authIdentity = directoryIdentity(home)
      assert((input.approvedContentsHash === undefined || input.approvedContentsHash === plan.contentsHash) &&
        (input.approvedAuthIdentity === undefined || input.approvedAuthIdentity === authIdentity),
      'NATIVE_APPROVAL', 'The reviewed workspace snapshot or authentication allocation changed.')
      if(!input.verificationOnly && contract.verification?.package_entries) {
        this.requirePackagePreflight(projectId,input.approvedContractHash,contract,plan.layout!)
      }
      assert(process.env.LOCALAPPDATA && path.dirname(home) === canonical(path.join(process.env.LOCALAPPDATA, 'Temp')),
        'AUTH_ISOLATION', 'The scheduled authentication home must be a direct child of the native Windows Temp directory.')
      task.queueApproval = { contractHash: input.approvedContractHash, workspaceRevision: plan.revision,
        approvedAt: task.createdAt, owner: input.owner, authHome: home, authIdentity,
        ...(input.approvedContentsHash ? {approvedContentsHash:input.approvedContentsHash}:{}),
        costReviewed: input.costReviewed === true, requireSpecialist: input.requireSpecialist === true,
        maxRunSeconds: contract.limits.max_run_seconds, maxRepairCycles: contract.limits.max_repair_cycles,
        ...(input.verificationOnly?{verificationOnly:true}:{}) }
      this.save(task)
      return task
    })
  }

  private scheduledCost(contract: any, reviewed: boolean) {
    const cost = contract.limits.cost
    assert(cost.enforcement !== 'hard' && cost.unavailable_action === 'human-review' && reviewed,
      'COST_REVIEW_REQUIRED', 'Monetary usage is unavailable. Scheduling requires advisory limits and explicit cost review.')
  }

  private schedulerBoundary() {
    assert(process.platform === 'win32' && this.directory === path.resolve(controlled.controllerDb),
      'ISOLATED_EXECUTION_UNSUPPORTED', 'Use the controlled Windows factory registry.')
  }

  schedulerStatus() { return leaseStatus(this.db, this.now()) }

  startScheduler() {
    this.schedulerBoundary()
    return this.transaction(() => acquireLease(this.db, this.now()))
  }

  renewScheduler(token: string) {
    return this.transaction(() => renewLease(this.db, token, this.now()))
  }

  stopScheduler() {
    this.schedulerBoundary()
    return this.transaction(() => stopLease(this.db, this.now()))
  }

  finishScheduler(token: string) {
    this.transaction(() => releaseLease(this.db, token))
  }

  noteScheduleIssue(token: string, id: string, revision: number, operation: string, code: string) {
    this.transaction(() => {
      ownLease(this.db, token, this.now())
      const task = this.task(id)
      if (!task.queueApproval || task.revision !== revision) return
      task.scheduleIssue = { revision, at: new Date(this.now()).toISOString(), operation, code }
      this.save(task)
    })
  }

  private schedulerAdmission(token: string, signal?: AbortSignal) {
    const lease = ownLease(this.db, token, this.now())
    assert(!lease.stop && !signal?.aborted, 'SCHEDULER_STOPPED', 'Scheduler is stopping before a new launch.')
  }

  private ready(task: Task, costReviewed = false) {
    const { validation } = this.lookup(task.projectId)
    assert(validation.status === 'valid', 'CONTRACT_NOT_READY',
      [...validation.errors, ...validation.blockers].join('\n'))
    for (const id of task.dependencies) assert(this.task(id).state === 'succeeded',
      'DEPENDENCY_NOT_READY', `Dependency has not succeeded: ${id}`)
    const { limits } = validation.contract
    assert(limits.cost.measurement !== 'unavailable' || costReviewed, 'COST_REVIEW_REQUIRED',
      'Record human review for unavailable cost telemetry.')
    assert(task.elapsedMs < limits.max_run_seconds * 1000, 'LIMIT_EXHAUSTED', 'Task time budget exhausted.')
    this.db.prepare('UPDATE projects SET data=? WHERE id=?').run(JSON.stringify({
      ...this.project(task.projectId), roots: [this.project(task.projectId).root, ...validation.roots ?? []]
    }), task.projectId)
    return validation
  }

  private update(task: Task, to: string, reason: string, now: number, reviewedActiveMs?: number) {
    const at = new Date(now).toISOString()
    const run = task.runs.at(-1)
    task.events.push({ from: task.state, to, reason, at, runId: run?.id ?? null })
    if (task.claim && !active.has(to)) {
      task.elapsedMs += reviewedActiveMs ?? Math.max(0, now - task.claim.started)
      task.claim = null
      if (run) Object.assign(run, { endedAt: at, outcome: to })
    }
    task.state = to
    task.revision++
    task.updatedAt = at
    this.save(task)
    return task
  }

  private save(task: Task) {
    this.db.prepare('UPDATE tasks SET data=? WHERE id=?').run(JSON.stringify(task), task.id)
  }

  private revision(task: Task, expected: number) {
    assert(task.revision === expected, 'REVISION_CONFLICT', `Reload task ${task.id} and use revision ${task.revision}.`)
  }

  claim(id: string, input: { revision: number; owner: string; costReviewed?: boolean }) {
    nonempty(input.owner)
    return this.transaction(() => {
      const task = this.task(id)
      this.revision(task, input.revision)
      assert(task.state === 'ready', 'INVALID_TRANSITION', 'Only ready tasks can be claimed.')
      assert(!this.listTasks(task.projectId).some(other => other.claim), 'OWNERSHIP_CONFLICT',
        'This project already has an active claim. Resolve it before claiming another task.')
      const validation = this.ready(task, input.costReviewed === true)
      assert(!validation.contract.execution, 'MANAGED_EXECUTION_REQUIRED',
        'Use task execute so readiness, launch and ownership are managed together.')
      assert(task.contractHash === validation.hash, 'CONTRACT_CHANGED', 'Return the task to blocked and revalidate.')
      const now = this.now()
      task.claim = { owner: input.owner, token: randomUUID(), heartbeat: now, started: now }
      task.runs.push({ id: randomUUID(), owner: input.owner, startedAt: new Date(now).toISOString(),
        evidence: [], evidenceStart: 0 })
      return this.update(task, 'running', 'claimed', now)
    })
  }

  private own(task: Task, token: unknown, now: number) {
    assert(task.claim && task.claim.token === token, 'OWNERSHIP_CONFLICT', 'Provide the current claim token.')
    assert(now - task.claim.heartbeat < 30_000, 'STALE_CLAIM', 'Stale claim requires explicit recovery.')
  }

  heartbeat(id: string, input: { revision: number; token: string }) {
    return this.transaction(() => {
      const task = this.task(id)
      this.revision(task, input.revision)
      const now = this.now()
      this.own(task, input.token, now)
      task.claim!.heartbeat = now
      task.updatedAt = new Date(now).toISOString()
      task.revision++
      this.save(task)
      return task
    })
  }

  transition(id: string, input: { revision: number; to: string; reason: string; token?: string;
    executionStopped?: boolean; costReviewed?: boolean; reviewed?: boolean; evidence?: Evidence[] }) {
    nonempty(input.reason)
    return this.transaction(() => {
      const task = this.task(id)
      this.revision(task, input.revision)
      const { to } = input
      assert(edges[task.state]?.includes(to), 'INVALID_TRANSITION', `Cannot move ${task.state} to ${to}.`)
      assert(task.state !== 'awaiting_review' || !task.runs.at(-1)?.execution, 'MANAGED_REVIEW_REQUIRED',
        'Use task review to record a managed approval or rejection.')
      assert(!task.claim || !task.runs.at(-1)?.execution, 'MANAGED_EXECUTION_REQUIRED',
        'Use the execution manager to reconcile a managed claim.')
      if (to === 'succeeded') assert(!task.runs.at(-1)?.execution, 'MANAGED_EXECUTION_REQUIRED',
        'Managed executions can succeed only through verified completion.')
      const now = this.now()
      if (task.claim) {
        this.own(task, input.token, now)
        if (!active.has(to)) assert(input.executionStopped === true, 'RUN_NOT_RECONCILED',
          'Confirm execution has stopped before releasing ownership.')
      }
      if (to === 'ready') task.contractHash = this.ready(task, input.costReviewed === true).hash!
      if (to === 'queued' && task.runs.length && !task.runs.at(-1)?.execution) {
        const { validation } = this.lookup(task.projectId)
        assert(validation.status === 'valid' && validation.hash === task.contractHash, 'CONTRACT_CHANGED',
          'Review the original contract and remaining budget before retrying a terminal task.')
        assert(task.repairs < validation.contract.limits.max_repair_cycles, 'LIMIT_EXHAUSTED',
          'No retry or repair attempts remain.')
        task.repairs++
      }
      if (to === 'repairing') assert(task.claim, 'CLAIM_REQUIRED',
        'For review rejection, block and revalidate before obtaining a new claim.')
      if (active.has(to) || to === 'succeeded' || to === 'awaiting_review') {
        const { validation } = this.lookup(task.projectId)
        assert(validation.status === 'valid' && validation.hash === task.contractHash, 'CONTRACT_CHANGED',
          'Contract changed or became unready. Reconcile the run and block the task.')
        const { limits, quality } = validation.contract
        const elapsed = task.elapsedMs + (task.claim ? Math.max(0, now - task.claim.started) : 0)
        assert(elapsed < limits.max_run_seconds * 1000, 'LIMIT_EXHAUSTED', 'Task time budget exhausted.')
        const run = task.runs.at(-1)!
        if (input.evidence !== undefined) {
          assert(Array.isArray(input.evidence) && task.claim, 'INVALID_EVIDENCE', 'Evidence requires an active claim and an array.')
          for (const item of input.evidence) {
            assert(item && typeof item.passed === 'boolean' && quality.gates.some((gate: any) => gate.id === item.gate),
              'INVALID_EVIDENCE', 'Provide a known gate and boolean result.')
            nonempty(item.artifact)
            assert(!path.isAbsolute(item.artifact) && !/[:\0]/.test(item.artifact) &&
              !item.artifact.split(/[\\/]/).includes('..'), 'INVALID_EVIDENCE', 'Use a contained relative artifact reference.')
            run.evidence.push({ gate: item.gate, passed: item.passed, artifact: item.artifact })
          }
        }
        if (to === 'repairing') {
          assert(task.repairs < limits.max_repair_cycles, 'LIMIT_EXHAUSTED', 'No repair attempts remain.')
          task.repairs++
          run.evidenceStart = run.evidence.length
        }
        if (to === 'succeeded' || to === 'awaiting_review') {
          for (const gate of quality.gates.filter((entry: any) => entry.required)) {
            assert(run.evidence.slice(run.evidenceStart).findLast(item => item.gate === gate.id)?.passed, 'GATE_NOT_PASSED',
              `Record passing evidence for gate ${gate.id}.`)
          }
        }
        if (to === 'succeeded') assert(input.reviewed === true, 'REVIEW_REQUIRED',
          'Record explicit approval of the task acceptance criteria.')
      }
      return this.update(task, to, input.reason, now)
    })
  }

  stale() {
    const now = this.now()
    return this.listTasks().filter(task => task.claim && now - task.claim.heartbeat >= 30_000)
      .map(task => ({ id: task.id, projectId: task.projectId, revision: task.revision,
        owner: task.claim!.owner, decision: 'Reconcile execution and external effects before releasing the claim.' }))
  }

  recover(id: string, input: { revision: number; executionStopped: boolean; reason: string }) {
    nonempty(input.reason)
    return this.transaction(() => {
      const task = this.task(id)
      this.revision(task, input.revision)
      const now = this.now()
      assert(task.claim && now - task.claim.heartbeat >= 30_000, 'CLAIM_NOT_STALE', 'Only stale claims can be recovered.')
      assert(!task.runs.at(-1)?.execution, 'MANAGED_EXECUTION_REQUIRED',
        'Use task reconcile to verify a managed execution receipt.')
      assert(input.executionStopped === true, 'RUN_NOT_RECONCILED',
        'Verify the prior execution has stopped. Preserve the claim if its outcome is uncertain.')
      return this.update(task, 'blocked', input.reason, now)
    })
  }

  executionPreflight(id: string, authHome: string) {
    const task = this.task(id)
    const project = this.lookup(task.projectId)
    assert(project.validation.status === 'valid', 'CONTRACT_NOT_READY',
      [...project.validation.errors, ...project.validation.blockers].join('\n'))
    const contract = project.validation.contract
    const plan = executionConfiguration(project.root, contract)
    assert(isDeepStrictEqual(project.executionPaths, plan.snapshot), 'EXECUTION_PATH_CHANGED',
      'Execution paths, identity or schema changed since registration. Review and re-register before launch.')
    const expectedAcceptance = `structured-output:${plan.config.result_gate ?? 'schema'}`
    assert(task.acceptance.length === 1 && task.acceptance[0] === expectedAcceptance, 'EXECUTION_ACCEPTANCE',
      `The probe supports exactly this acceptance criterion: ${expectedAcceptance}`)
    return { task, project, contract, plan, home: isolatedHome(authHome) }
  }

  beginExecution(_id: string, _input: { revision: number; owner: string; authHome: string; costReviewed?: boolean }): never {
    return requireIsolatedExecution()
  }

  runControlled(id: string, input: ControlledInput, signal?: AbortSignal, verificationOnly = false) {
    return this.runControlledWorkflow(id, input, signal, verificationOnly)
  }

  private requirePackagePreflight(projectId:string,hash:string,contract:any,layout:ReturnType<typeof controlled.controlledLayout>) {
    const work=snapshot(layout)
    const fingerprint=digest(JSON.stringify(work.work))
    const candidate=this.listTasks(projectId).find(candidate=>{
      const execution=candidate.runs.at(-1)?.execution
      return !candidate.claim && (candidate.state==='awaiting_review'||candidate.state==='succeeded') &&
        execution?.contractHash===hash && execution.result?.qualitySnapshot===fingerprint &&
        execution.result.effectsUncertain===false && (execution.result.outcome==='verification-only'||candidate.state==='succeeded')
    })
    const prior=candidate?.runs.at(-1)?.execution
    assert(candidate && prior && qualityDecision(qualityPolicy(contract),durableQuality(candidate,prior,contract,work,true))==='pass',
    'PACKAGE_PREFLIGHT','Run project verify for this package snapshot before approving development.')
  }

  async runScheduled(id: string, revision: number, token: string, signal?: AbortSignal) {
    this.schedulerAdmission(token, signal)
    const task = this.task(id)
    const approval = task.queueApproval
    assert(approval, 'NATIVE_APPROVAL', 'The task has no persisted scheduling approval.')
    return this.runControlledWorkflow(id, { revision, owner: approval.owner, authHome: approval.authHome,
      costReviewed: approval.costReviewed, approvedContractHash: approval.contractHash,
      requireSpecialist: approval.requireSpecialist }, signal, approval.verificationOnly===true, token)
  }

  private async runControlledWorkflow(id: string, input: ControlledInput, signal?: AbortSignal,
    verificationOnly = false, schedulerToken?: string) {
    assert(typeof input.approvedContractHash === 'string' && /^[a-f0-9]{64}$/.test(input.approvedContractHash) &&
      (input.requireSpecialist === undefined || typeof input.requireSpecialist === 'boolean'),
    'NATIVE_APPROVAL', 'Provide the reviewed contract digest and an explicit native policy.')
    assert(process.platform === 'win32' && this.directory === path.resolve(controlled.controllerDb),
      'ISOLATED_EXECUTION_UNSUPPORTED', 'Use the local Windows factory registry for the approved workflow.')
    assert(!this.task(id).queueApproval || schedulerToken, 'SCHEDULER_REQUIRED', 'Use the scheduler for an approved queued task.')
    const { task, project, contract, plan } = this.executionPreflight(id, input.authHome)
    assert(verificationOnly || contract.verification?.browser_required!==true || contract.verification?.package_browser,
      'BROWSER_BINDING', 'This package project needs a verified application browser binding before managed development.')
    assert(!contract.verification?.package_browser || contract.verification.package_browser_host===true,
      'BROWSER_APPROVAL', 'Approve the host browser boundary for this trusted project before running.')
    if(!verificationOnly && contract.verification?.package_entries && plan.layout)
      this.requirePackagePreflight(task.projectId,input.approvedContractHash,contract,plan.layout)
    const previous = task.runs.at(-1)?.execution
    const offlineRepair = verificationOnly && task.state === 'failed' &&
      previous?.result?.outcome === 'verification-only' && previous.result.deterministicFailure === true &&
      previous.result.effectsUncertain === false
    assert(plan.layout && project.validation.hash === input.approvedContractHash &&
      ((task.state === 'queued' || task.state === 'ready') && task.runs.length === 0 || offlineRepair) && !signal?.aborted,
    'NATIVE_APPROVAL', 'Controlled execution requires a new approved task and the exact reviewed project contract.')
    this.revision(task, input.revision)
    const binding = { contractHash: input.approvedContractHash, requireSpecialist: input.requireSpecialist === true,
      verificationOnly, schedulerToken, signal }
    const layout = plan.layout
    const local=plan.policy===localOperation
    const separatePlan=!local || usesLocalPlanning(contract,input.requireSpecialist)
    const gateDefinitions = qualityPolicy(contract)
    const reserve=gateDefinitions.reduce((sum,gate)=>sum+gate.timeoutMs,0)
    const timePolicy = local ? {qualityReserveMs:reserve+10000,minimumRepairMs:reserve+80000} :
      contract.verification?.version === 2 ? staticBudget(gateDefinitions) : null
    if (local) assert(schedulerToken && (!input.requireSpecialist || contract.expertise.delegation.mode==='conditional'),
      'NATIVE_APPROVAL','Trusted local execution requires scheduler approval.')
    assert(!verificationOnly || (contract.verification && contract.controlled_native.checks.length === 0 &&
      task.request === 'Run approved non-model verification only.'),
      'QUALITY_BINDING', 'Non-model verification requires its own explicit task and approved contract.')
    const candidates = catalogue(contract)
    const eligible = contract.expertise.skills.filter((skill: any) => !contract.skill_catalogue ||
      candidates.some((item: any) => item.id === skill.id && item.status === 'approved' &&
        contract.quality.gates.some((gate: any) => gate.required && gate.id === item.gate)))
    const skillRefs = eligible.map((skill: any) => ({ id: skill.id, scope: skill.scope, catalogue: skill.catalogue_ref }))
    const planLimits = { skills: skillRefs.map((skill: { id: string }) => skill.id), tools: [plan.config.tool_id],
      gates: contract.quality.gates.filter((gate: any) => gate.required).map((gate: any) => gate.id as string),
      repairs: contract.limits.max_repair_cycles as number,
      specialist: (binding.requireSpecialist ? 'required' : contract.expertise.delegation.mode === 'conditional' &&
        contract.expertise.delegation.max_concurrent_agents === 2 ? 'optional' : 'disabled') as 'required' | 'optional' | 'disabled' }
    if (offlineRepair) assert(task.repairs < contract.limits.max_repair_cycles &&
      task.elapsedMs < contract.limits.max_run_seconds * 1000, 'LIMIT_EXHAUSTED', 'The verification repair budget is exhausted.')
    const start = offlineRepair ? this.transition(id, { revision: task.revision, to: 'queued',
      reason: 'Operator supplied a bounded non-model fixture correction.' }) : task
    let ready = start.state === 'ready' ? start : this.transition(id, { revision: start.revision,
      to: 'ready', reason: 'Operator approved a pinned synthetic native contract.', costReviewed: input.costReviewed })
    for (;;) {
      const started = this.beginManagedExecution(id, { ...input, revision: ready.revision }, true, binding)
      const token = started.task.claim!.token
      const execution = started.task.runs.at(-1)!.execution!
      mkdirSync(execution.directory)
      this.sealFixtureExecutionDirectory(id, token, execution.id)
      const deadline = this.now() + started.deadline

      const record = (update: (current: NonNullable<Run['execution']>, currentTask: Task) => void) =>
        this.transaction(() => {
          const { task, execution: current } = this.executionOwner(id, token, execution.id)
          update(current, task)
          task.claim!.heartbeat = this.now()
          task.revision++
          this.save(task)
          return task
        })
      const takeSnapshot = () => snapshot(layout)
      const verify = () => this.verifyManagedQuality(id, token, execution.id, deadline, verificationOnly, signal)
      const stage = async (phase: 'diagnostic-read' | 'diagnostic-write' | 'plan' | 'write', schema?: Buffer, prompt?: string, phaseDeadline = deadline) => {
        assert(!signal?.aborted && phaseDeadline > this.now(), 'NATIVE_CANCELLED', 'The native workflow was cancelled or exhausted its deadline.')
        const phaseId = randomUUID()
        const directory = path.join(execution.directory, phaseId)
        mkdirSync(directory)
        mkdirSync(path.join(directory, 'runtime-temp'))
        if (!schema) mkdirSync(path.join(directory, 'empty-home'))
        else {
          writeFileSync(path.join(directory, 'response.schema.json'), schema, { flag: 'wx' })
          writeFileSync(path.join(directory, 'prompt.txt'), prompt!, { flag: 'wx' })
        }
        record(current => Object.assign(current.controlled!, { phase, phaseId, phaseIdentity: directoryIdentity(directory) }))
        const capture = await superviseControlled(id, directory, phase, phaseDeadline - this.now(), (identity, bytes) =>
          record(current => {
            if (phase === 'write') {
              if (identity) current.identity = identity
              current.stdoutBytes = bytes
            }
          }), signal)
        return { directory, phaseId, capture, authenticated: trustedNativeCapture(capture, directory) }
      }
      try {
        for (const phase of ['diagnostic-read', 'diagnostic-write'] as const) {
          const result = await stage(phase)
          const currentSnapshot = takeSnapshot()
          const unchanged = sameWorkspace(execution.initial!, currentSnapshot)
          const passed = result.authenticated && !result.capture.reason && result.capture.receipt?.exitCode === 0 &&
            result.capture.stdout.toString('utf8').trim() === 'CONTROLLED_MXC_OK' && unchanged
          record(current => current.controlled!.phases.push({ id: result.phaseId, phase, result: {
            passed, unchanged, indexDrift: indexDrift(execution.initial!, currentSnapshot), trusted: result.authenticated, receipt: result.capture.receipt,
            supervisorExit: result.capture.supervisorExit, elapsedMs: result.capture.elapsedMs,
            // Diagnostic inputs are fixed synthetic canaries. Model diagnostics are never persisted here.
            diagnostic: !passed ? result.capture.stderr.toString('utf8').slice(0, 1500) : undefined
          } }))
          assert(passed, 'NATIVE_PREFLIGHT', `The scoped MXC ${phase} diagnostic rejected this workspace.`)
        }
        if (verificationOnly) {
          this.transaction(() => {
            const { task: claimed, execution: current } = this.executionOwner(id, token, execution.id)
            current.result = { outcome: 'verification-only', effectsUncertain: false }
            this.update(claimed, 'verifying', 'Approved non-model verification of existing fixture.', this.now())
          })
          return await verify()
        }
        let development = execution.controlled!.development
        if (!development && separatePlan) {
          const prompt = [
            'Return a concise development plan using the response schema. This entire turn is read-only. Do not edit files.',
            `Requirement: ${task.request}`,
            `Read applicable project instructions: ${JSON.stringify(contract.instructions.project_files)}.`,
            `Declared stack: ${JSON.stringify(contract.stack.components.map(({name}:any)=>name))}. Inspect relevant source before selecting expertise.`,
            `Use exactly these required gate IDs: ${JSON.stringify(planLimits.gates)}. Tool IDs: ${JSON.stringify(planLimits.tools)}.`,
            `Approved ${local?'application directories':'edit paths'} for the later writer: ${JSON.stringify(local?layout.writeDirectories:layout.targetPaths)}. Repair limit: ${planLimits.repairs}.`,
            workItemInstruction,
            'Keep the plan short. Do not include private reasoning or raw tool payloads.',
            `Skill catalogue references: ${JSON.stringify(skillRefs)}. Suggest relevant IDs from this list only.`,
            planLimits.specialist === 'disabled' ? 'Do not delegate. Return no specialists.' :
              (planLimits.specialist === 'required'
                ? 'This acceptance explicitly requires exactly one native read-only specialist. Spawn one for a separable question, inherit the current model and permissions, and use only the minimum task context. Wait for actual completion and integrate its findings in specialists.'
                : 'You may use one native read-only exploration specialist only for a genuinely separable question. If used, wait for actual completion and integrate the findings in specialists.') +
              ' Use native V1 wait_agent with targets containing exactly the ID returned by spawn_agent. Wait until that exact target reports completed. An empty wait or notification cannot substitute for its status. Never spawn a second specialist or delegate further. If spawning fails, do not retry or invent a specialist. In context, report one sanitized failure category (missing parent thread/rollout, thread limit, invalid arguments, permission, authentication, or unknown). Do not include raw errors or identifiers.'
          ].join('\n')
          const planningSchema = Buffer.from(JSON.stringify(developmentPlanSchema))
          const result = await stage('plan', planningSchema, prompt)
          const assessment = assess(result.capture, result.directory, developmentPlanSchema, false,
            { specialists: execution.controlled!.specialists, requireIdentifiedStatus: true }, result.authenticated)
          const currentSnapshot = takeSnapshot()
          const unchanged = sameWorkspace(execution.initial!, currentSnapshot)
          record(current => current.controlled!.phases.push({ id: result.phaseId, phase: 'plan',
            result: { ...assessment, trusted: result.authenticated, unchanged, indexDrift: indexDrift(execution.initial!, currentSnapshot), receipt: result.capture.receipt } }))
          assert(result.authenticated && assessment.outcome === 'completed' && unchanged &&
            digest(artifactBytes(result.directory, 'response.schema.json')) === digest(planningSchema),
          'PLANNING_EXECUTION', 'Planning did not finish with trusted read-only completion.')
          const bytes = artifactBytes(result.directory, 'final.json')
          assert(digest(bytes) === assessment.finalHash, 'PLANNING_EXECUTION', 'Planning output changed after validation.')
          development = validateDevelopmentPlan(JSON.parse(bytes.toString('utf8')), planLimits, assessment.delegation.completed)
          record(current => { current.controlled!.development = development })
        }
        assert(sameWorkspace(execution.initial!, takeSnapshot()), 'WORKSPACE_EFFECTS', 'Workspace changed before the writer.')
        const selected = contract.skill_catalogue ? loadReviewedSkills(contract, layout.source, layout.work, [...new Set([
          ...eligible.filter((entry: any) => entry.required).map((entry: any) => entry.id as string), ...(development?.plan.skills ?? [])
        ])]) : []
        const skillInstructions = selected.map(({ instructions, ...evidence }) => ({ evidence, instructions }))
        if (selected.length) record(current => {
          current.controlled!.skills = skillInstructions.map(({ evidence, instructions }) => ({
            ...evidence, loading: 'explicit-reviewed-writer-input', instructionHash: digest(instructions)
          }))
        })
        const prompt = [
          development ? 'Implement the requirement using the verified plan in dependency order. You are the only writer. Do not delegate.' :
            'Read the approved project instructions, plan within this turn, and implement as the only writer. Do not delegate.',
          `Requirement: ${task.request}`,
          `Project instructions: ${JSON.stringify([...contract.instructions.project_files,...contract.instructions.architecture_files])}. Read the applicable files first.`,
          local ? `Approved app directories: ${JSON.stringify(layout.writeDirectories)}. Create, change or delete app files only inside them. Do not change checks, tooling or instructions, use Git or external integrations.` :
            `Approved paths: ${JSON.stringify(layout.targetPaths)}. Do not change other files or use Git, network or external integrations.`,
          development ? `Verified planning handoff: ${JSON.stringify(development)}.` : '',
          ...staticWriterPolicy(contract.verification),
          ...(contract.verification?.package_browser?[
            `Required browser interactions: ${JSON.stringify(contract.verification.package_browser.checks)}. Keep the approved assertions and build configuration unchanged.`
          ]:[]),
          ...skillInstructions.map(skill => `Reviewed skill ${skill.evidence.id}:\n${skill.instructions}`),
          started.task.repairs ? `Bounded repair. Fix only these observed failures: ${JSON.stringify(
            (ready.runs.at(-1)?.execution?.result?.gates as QualityObservation[] | undefined)
              ?.filter(gate => gate.status === 'FAIL').map(({gate, reason, browser, diagnostic}) => ({gate, reason, diagnostic,
                checks: browser?.screenshots.map(shot=>({width:shot.width,accessible:shot.accessible,layout:shot.layout,
                  failed:shot.assertions?.filter(check=>!check.passed).slice(0,12)}))})) ?? ['byte verification'])}` : '',
          'Return the structured result after implementing. The controller will independently verify all gates.'
        ].join('\n')
        const writerDeadline = timePolicy ? deadline - timePolicy.qualityReserveMs : deadline
        if (timePolicy && writerDeadline <= this.now() + 5000) {
          assert(sameWorkspace(execution.initial!, takeSnapshot()), 'WORKSPACE_EFFECTS', 'Workspace changed before a budget stop.')
          return this.transaction(() => {
            const { task: currentTask, execution: current } = this.executionOwner(id, token, execution.id)
            current.result = { outcome: 'writer-not-started-budget', effectsUncertain: false, deterministicFailure: false }
            return this.update(currentTask, 'failed', 'Insufficient approved writer time after reserving quality time; writer not started.', this.now())
          })
        }
        const write = await stage('write', started.plan.schemaBytes, prompt, writerDeadline)
        let finished = this.finishFixtureExecution(id, token, execution.id, write.capture)
        if (finished.state === 'verifying' && gateDefinitions.length) finished = await verify()
        const outcome = finished.runs.at(-1)?.execution?.result
        if (finished.state !== 'failed' || outcome?.deterministicFailure !== true ||
          finished.repairs >= (development?.plan.max_repairs ?? contract.limits.max_repair_cycles) || signal?.aborted) return finished
        if (timePolicy && Math.min(plan.config.timeout_seconds * 1000,
          contract.limits.max_run_seconds * 1000 - finished.elapsedMs) < timePolicy.minimumRepairMs) {
          // The earlier deterministic failure already released its claim. Do not
          // reserve a repair or start another model turn with inadequate time.
          return this.transaction(() => {
            const current = this.task(id)
            this.revision(current, finished.revision)
            current.runs.at(-1)!.execution!.investigation =
              'Repair not dispatched: remaining approved time cannot cover the minimum writer, diagnostics and quality allowance.'
            current.revision++
            this.save(current)
            return current
          })
        }
        const retry = this.transition(id, { revision: finished.revision, to: 'queued', reason: 'Verified deterministic failure eligible for repair.' })
        ready = this.transition(id, { revision: retry.revision, to: 'ready', reason: 'Revalidated original contract and repair budget.',
          costReviewed: input.costReviewed })
      } catch (error) {
        return record(current => {
          current.result ??= { outcome: 'unreconciled', effectsUncertain: true }
          current.investigation = error instanceof Error ? error.message : 'Native phase outcome is uncertain.'
        })
      }
    }
  }

  private async verifyManagedQuality(id: string, token: string, executionId: string, deadline: number,
    verificationOnly: boolean, signal?: AbortSignal, completed: QualityObservation[] = []) {
      const { task, execution } = this.executionOwner(id, token, executionId)
      const project = this.lookup(task.projectId)
      const contract = project.validation.contract
      assert(project.validation.status === 'valid' && project.validation.hash === execution.contractHash &&
        contract.verification && execution.controlled && task.state === 'verifying',
        'QUALITY_BINDING', 'The original approved quality contract and verifying claim are required.')
      const layout = controlled.controlledLayout(project.root, contract)
      const gateDefinitions = qualityPolicy(contract)
      const takeSnapshot = () => snapshot(layout)
      const record = (update: (current: NonNullable<Run['execution']>) => void) =>
        this.transaction(() => {
          const { task, execution: current } = this.executionOwner(id, token, executionId)
          update(current)
          task.claim!.heartbeat = this.now()
          task.revision++
          this.save(task)
          return task
        })
        const qualityStart = takeSnapshot()
        if (!verificationOnly) {
          const verified = this.task(id).runs.at(-1)?.execution?.result?.verification as {contentsHash: string} | undefined
          assert(verified?.contentsHash === digest(JSON.stringify(qualityStart.work)) &&
            !!execution.initial && equivalentSource(execution.initial, qualityStart) &&
            isDeepStrictEqual(qualityStart.sibling, execution.initial?.sibling) &&
            isDeepStrictEqual(qualityStart.scratch, execution.initial?.scratch) &&
            qualityStart.controllerCanary === execution.initial?.controllerCanary,
          'WORKSPACE_EFFECTS', 'Quality gates must receive the same verified writer snapshot.')
        }
        const qualityHash = digest(JSON.stringify(qualityStart.work))
        const observations = [...completed]
        let browserDependencyFailure:QualityObservation|undefined
        for (const gate of gateDefinitions.slice(completed.length)) {
          if(gate.kind==='browser' && contract.verification.package_browser) {
            browserDependencyFailure=observations.find(item=>item.gate==='build' && item.status!=='PASS')
            if(browserDependencyFailure) break
          }
          assert(!signal?.aborted && deadline > this.now(), 'QUALITY_BINDING', 'No quality execution budget remains.')
          const phaseId = randomUUID()
          const directory = path.join(execution.directory, phaseId)
          mkdirSync(directory)
          record(current => Object.assign(current.controlled!, {
            phase: 'quality', phaseId, phaseIdentity: directoryIdentity(directory), qualityGate: gate.gate
          }))
          const capture = await superviseQuality(id, directory, gate.gate, Math.min(gate.timeoutMs, deadline - this.now()), qualityStart.work,
            () => record(() => {}), signal, token)
          assert(verifyQualityInput(contract.verification,artifactBytes(directory,'gate-input.json'),qualityStart.work),
            'WORKSPACE_EFFECTS','Staged quality input changed during the gate.')
          const commandRef=contract.quality.gates.find((item:any)=>item.id===gate.gate).command_ref
          const command=gate.kind==='node'?localCommand(contract,commandRef):undefined
          const gateConfig=command ? {nodeTest:command.args[0]==='--test'} :
            gate.kind==='browser' && contract.verification.package_browser ?
              {...contract.verification,package_browser:packageBrowserFor(contract.verification.package_browser,
                verificationOnly,qualityStart.work,execution.initial?.source)} :
              contract.verification
          const trusted=trustedNativeCapture(capture,directory)
          if (command?.tool && commandRef==='build' && trusted && capture.receipt?.exitCode===0 &&
              !capture.reason && !capture.receipt.terminated) {
            const stage=path.join(packageRoot(contract.reporting.artifact_root),phaseId)
            const manifest=packageBuildEvidence(stage)
            writeFileSync(path.join(directory,'gate-output','package-build.json'),JSON.stringify(manifest),{flag:'wx'})
          }
          const evidence = qualityEvidence(capture, trusted, directory,
            gate.kind, contract.quality.browser_matrix.map((entry: any) => entry.viewport),gateConfig)
          const observation = { ...evidence, gate: gate.gate, kind: gate.kind, required: gate.required, projectId: task.projectId,
            taskId: id, executionId: execution.id, contractHash: execution.contractHash,
            artifact: `${execution.id}/${phaseId}/gate.json`, snapshotHash: qualityHash }
          writeFileSync(path.join(directory, 'gate.json'), JSON.stringify(observation, null, 2), { flag: 'wx' })
          observations.push(observation)
          record(current => current.controlled!.phases.push({ id: phaseId, phase: 'quality', result: observation }))
          if (evidence.status === 'UNCERTAIN') break
        }
        const finalSnapshot = takeSnapshot()
        const unchanged = sameWorkspace(qualityStart, finalSnapshot)
        const decision = unchanged && this.now() <= deadline && !observations.some(item => item.status === 'UNCERTAIN')
          ? browserDependencyFailure ? browserDependencyFailure.category==='deterministic'?'repair':'block':
            qualityDecision(gateDefinitions, observations) : 'hold'
        return this.transaction(() => {
          const { task: currentTask, run, execution: current } = this.executionOwner(id, token, execution.id)
          assert(currentTask.state === 'verifying' && this.lookup(task.projectId).validation.hash === current.contractHash,
            'QUALITY_BINDING', 'Gate evidence lost its original contract or ownership.')
          for (const observation of observations) run.evidence.push({
            gate: observation.gate, passed: observation.status === 'PASS', artifact: observation.artifact
          })
          Object.assign(current.result ??= {}, { gates: observations, deterministicFailure: decision === 'repair',
            effectsUncertain: decision === 'hold', qualitySnapshot: digest(JSON.stringify(qualityStart.work)), indexDrift: indexDrift(qualityStart, finalSnapshot) })
          if (decision === 'hold') {
            current.investigation = 'Quality termination, evidence, budget or workspace effects require review.'
            currentTask.revision++
            this.save(currentTask)
            return currentTask
          }
          if (decision === 'repair' || decision === 'block') {
            return this.update(currentTask, decision === 'repair' ? 'failed' : 'blocked',
              decision === 'repair' ? 'Required quality gate failed. Review its deterministic evidence.' :
                'Required quality tooling was unavailable. Resolve the recorded gate before running again.', this.now())
          }
          if (contract.verification.browser_required===true && !contract.verification.package_browser) return this.update(currentTask,'blocked',
            'Offline package checks passed. Application browser verification remains unbound.',this.now())
          delete current.investigation
          if (contract.verification.review) current.controlled!.reviewCheckpoint = { snapshotHash: qualityHash, verificationOnly }
          return this.update(currentTask, contract.verification.review ? 'awaiting_review' : 'succeeded',
            'All required supervised quality gates passed.', this.now())
        })
  }

  private managedCheckpoint(id: string, input: ManagedIdentity) {
    assert(process.platform === 'win32' && this.directory === path.resolve(controlled.controllerDb),
      'ISOLATED_EXECUTION_UNSUPPORTED', 'Use the controlled Windows factory registry.')
    const task = this.task(id)
    this.revision(task, input.revision)
    const run = task.runs.at(-1)
    const execution = run?.execution
    assert(task.projectId === input.projectId && run?.id === input.runId && execution?.id === input.executionId &&
      execution?.controlled && execution.cliVersion === PINNED_VERSION && execution.fixturePhase === 'launch-intent' &&
      this.executionDirectoryMatches(execution) && !this.listTasks().some(other => other.id !== id && other.claim),
    'OWNERSHIP_CONFLICT', 'The managed checkpoint identity, evidence directory or exclusive ownership changed.')
    const project = this.lookup(task.projectId)
    const contract = project.validation.contract
    assert(project.validation.status === 'valid' && contract.verification &&
      project.validation.hash === execution.contractHash && task.contractHash === execution.contractHash &&
      contract.contract_revision === execution.contractRevision,
    'CONTRACT_CHANGED', 'The original approved quality contract changed.')
    const plan = executionConfiguration(project.root, contract)
    assert(plan.layout && isDeepStrictEqual(plan.snapshot, project.executionPaths) &&
      plan.snapshot.schemaHash === execution.schemaHash && plan.revision === execution.workspaceRevision &&
      execution.directory === path.join(contract.reporting.artifact_root, execution.id),
    'EXECUTION_PATH_CHANGED', 'The approved execution paths or revision changed.')
    return { task, run, execution, contract, plan, current: snapshot(plan.layout) }
  }

  resumeManagedQuality(id: string, input: ManagedIdentity, signal?: AbortSignal) {
    return this.continueManagedQuality(id, input, signal)
  }

  resumeScheduledQuality(id: string, input: ManagedIdentity, token: string, signal?: AbortSignal) {
    return this.continueManagedQuality(id, input, signal, token)
  }

  private async continueManagedQuality(id: string, input: ManagedIdentity, signal?: AbortSignal, schedulerToken?: string) {
    const resumed = this.transaction(() => {
      if (schedulerToken !== undefined) this.schedulerAdmission(schedulerToken, signal)
      const { task, execution, contract, plan, current } = this.managedCheckpoint(id, input)
      if (schedulerToken !== undefined) {
        assert(task.queueApproval?.contractHash === execution.contractHash &&
          task.queueApproval.workspaceRevision === execution.workspaceRevision,
        'NATIVE_APPROVAL', 'Automatic continuation requires the original scheduling approval.')
      }
      const now = this.now()
      const prior = task.claim
      assert(task.state === 'verifying' && prior && prior.started <= prior.heartbeat &&
        now - prior.heartbeat >= 30_000 && !signal?.aborted,
      'CLAIM_NOT_STALE', 'Quality continuation requires a stale verifying claim.')
      assert(prior.authHome && prior.authHome === execution.controlled!.authHome.toLowerCase(),
        'AUTH_ISOLATION', 'Original managed ownership reservation changed.')
      const checkpoint = writerEvidence(execution, task.runs, current, contract, plan.schema)
      supportedQualityPhase(execution)
      const completed = durableQuality(task, execution, contract, current)
      const active = prior.heartbeat - prior.started
      const remaining = Math.min(checkpoint.budgetMs - checkpoint.chargedMs - active,
        contract.limits.max_run_seconds * 1000 - task.elapsedMs - active)
      assert(Number.isSafeInteger(checkpoint.budgetMs) && Number.isSafeInteger(checkpoint.chargedMs) &&
        checkpoint.chargedMs >= 0 && Number.isFinite(remaining) && remaining > 0 && task.repairs === checkpoint.repairs &&
        task.repairs <= contract.limits.max_repair_cycles,
      'LIMIT_EXHAUSTED', 'The original time or repair budget cannot authorize continuation.')
      checkpoint.chargedMs += active
      task.elapsedMs += active
      task.claim = { ...prior, token: randomUUID(), started: now, heartbeat: now }
      const continuations = execution.controlled!.qualityContinuations ??= []
      continuations.push({
        previousHeartbeat: prior.heartbeat, chargedMs: active, resumedAt: now
      })
      this.update(task, 'verifying', 'Recovered verified writer checkpoint for deterministic quality only.', now)
      return { token: task.claim.token, executionId: execution.id, deadline: now + remaining, completed }
    })
    try {
      return await this.verifyManagedQuality(id, resumed.token, resumed.executionId, resumed.deadline, false, signal, resumed.completed)
    } catch (error) {
      return this.transaction(() => {
        const { task, execution } = this.executionOwner(id, resumed.token, resumed.executionId)
        execution.investigation = error instanceof Error ? error.message : 'Quality-only continuation stopped.'
        task.revision++
        this.save(task)
        return task
      })
    }
  }

  reviewManagedTask(id: string, input: ManagedIdentity & { reviewer: string; decision: 'approve' | 'reject'; reason: string }) {
    nonempty(input.reviewer)
    nonempty(input.reason)
    assert(input.reviewer.length <= 120 && input.reason.length <= 1000 &&
      (input.decision === 'approve' || input.decision === 'reject'), 'INVALID_INPUT', 'Provide a bounded reviewer name and decision reason.')
    return this.transaction(() => {
      const { task, run, execution, contract, plan, current } = this.managedCheckpoint(id, input)
      const checkpoint = execution.controlled!.reviewCheckpoint
      assert(task.state === 'awaiting_review' && !task.claim && !run.review && checkpoint && contract.verification.review === true,
        'MANAGED_REVIEW_REQUIRED', 'Only an undecided managed review checkpoint can be reviewed.')
      assert(execution.result?.effectsUncertain === false,
        'QUALITY_CHECKPOINT', 'Execution effects have not been resolved.')
      if (input.decision === 'approve') {
        assert(checkpoint.snapshotHash === digest(JSON.stringify(current.work)) &&
          checkpoint.snapshotHash === execution.result.qualitySnapshot,
        'WORKSPACE_EFFECTS', 'The reviewed workspace snapshot changed.')
        if (checkpoint.verificationOnly) {
          assert(execution.result.outcome === 'verification-only' && execution.initial && sameWorkspace(execution.initial, current),
            'WORKSPACE_EFFECTS', 'Non-model verification evidence or protected workspace changed.')
        } else {
          writerEvidence(execution, task.runs, current, contract, plan.schema)
          for (const check of contract.controlled_native.checks) {
            assert(current.work[check.path] === check.sha256 &&
              run.evidence.some(item => item.gate === check.gate && item.passed === true),
            'QUALITY_CHECKPOINT', 'A required writer gate is missing or failed.')
          }
        }
        const completed = durableQuality(task, execution, contract, current, true)
        assert(completed.length === qualityPolicy(contract).length &&
          qualityDecision(qualityPolicy(contract), completed) === 'pass' &&
          isDeepStrictEqual(completed, execution.result.gates) &&
          completed.filter(gate => gate.required).every(gate =>
            run.evidence.some(item => item.gate === gate.gate && item.passed === true && item.artifact === gate.artifact)),
        'QUALITY_CHECKPOINT', 'All required gates must have durable passing evidence.')
      }
      const now = this.now()
      run.review = { projectId: task.projectId, taskId: id, runId: run.id, executionId: execution.id, revision: task.revision,
        reviewer: input.reviewer.trim(), decision: input.decision, reason: input.reason.trim(),
        at: new Date(now).toISOString(), snapshotHash: checkpoint.snapshotHash }
      run.outcome = input.decision === 'approve' ? 'succeeded' : 'blocked'
      return this.update(task, run.outcome,
        input.decision === 'approve' ? 'Operator approved the verified managed result.' :
          'Operator rejected the managed result. Explicit revalidation is required.', now)
    })
  }

  // Operator-reviewed recovery of the exact stopped b403 checkpoint only.
  // Reuses the original task/run/claim and quality engine. No model launch
  // method is reachable from this entry point, including on gate failure.
  async resumeB403Quality(expectedRevision: number) {
    assert(process.platform === 'win32' && this.directory === path.resolve(controlled.controllerDb),
      'ISOLATED_EXECUTION_UNSUPPORTED','Use the original local Windows registry.')
    const recovered = this.transaction(() => {
      const task = this.task(b403Task)
      this.revision(task,expectedRevision)
      const e = assertB403RecoveryState(task)
      assert(!this.listTasks().some(other => other.id !== task.id && other.claim) &&
        this.executionDirectoryMatches(e),
      'RECOVERY_EVIDENCE','Another claim exists or the original execution directory changed.')
      const project = this.lookup(b403Project)
      const contract = project.validation.contract
      assert(project.validation.status === 'valid' && project.validation.hash === e.contractHash &&
        project.root === path.join(controlled.disposableRoot,b403Project,'source') &&
        task.contractHash === e.contractHash && e.cliVersion === PINNED_VERSION,
      'CONTRACT_CHANGED','Original registered b403 contract changed.')
      const plan = executionConfiguration(project.root,contract)
      assert(isDeepStrictEqual(plan.snapshot,project.executionPaths) && plan.revision === e.workspaceRevision &&
        plan.snapshot.schemaHash === e.schemaHash && path.dirname(e.directory) === contract.reporting.artifact_root &&
        path.basename(e.directory) === e.id && /^[a-f0-9-]{36}$/.test(e.id),
      'EXECUTION_PATH_CHANGED','Original b403 paths, revision or schema changed.')
      const layout = controlled.controlledLayout(project.root,contract)
      const gates = qualityPolicy(contract)
      assert(isDeepStrictEqual(gates.map(g=>g.kind),['build','test','browser']) &&
        gates.every(g=>g.required) && contract.verification.review === false,
      'QUALITY_BINDING','Original three required quality gates are not available.')
      const c=e.controlled
      for (const p of c.phases) {
        const termination = readTermination(path.join(e.directory,p.id))
        assert(termination.receipt && isDeepStrictEqual(termination.receipt,p.result.receipt) &&
          termination.receipt.exitCode === 0 && termination.receipt.reason === 'exited',
          'RECOVERY_EVIDENCE','Original diagnostic/planning supervisor evidence changed.')
      }
      const pdir=path.join(e.directory,b403Plan)
      const planBytes=artifactBytes(pdir,'final.json')
      assert(digest(planBytes)===c.phases[2].result.finalHash &&
        isDeepStrictEqual(JSON.parse(planBytes.toString('utf8')),c.development.plan),
      'RECOVERY_EVIDENCE','Persisted specialist planning result changed.')
      const [skill]=loadReviewedSkills(contract,project.root,layout.work,['disclosure-label'])
      assert(c.skills?.some((s:any)=>s.id===skill.id && s.loading==='explicit-reviewed-writer-input' &&
        s.instructionHash===digest(skill.instructions)) && !c.skills?.some((s:any)=>s.id==='api-pagination'),
      'RECOVERY_EVIDENCE','Approved writer skill evidence changed.')
      const writer=path.join(e.directory,b403Writer)
      const termination=readTermination(writer)
      const final=artifactBytes(writer,'final.json')
      assert(directoryIdentity(writer)===c.phaseIdentity &&
        termination.receipt?.reason==='exited' && termination.receipt.exitCode===0 &&
        isDeepStrictEqual(termination.identity,e.identity) &&
        digest(final)===e.result.finalHash &&
        digest(artifactBytes(writer,'response.schema.json'))===e.schemaHash &&
        !checkSchema(JSON.parse(final.toString('utf8')),plan.schema).length,
      'RECOVERY_EVIDENCE','Original writer identity, termination, output or schema changed.')
      const bytes=artifactBytes(writer,'verification.json')
      const verification=validateB403WriterHandoff(task,snapshot(layout),contract,JSON.parse(bytes.toString('utf8')))
      const now=this.now()
      const {activeMsCharged,remaining}=recoveryBudget(task,now,contract.limits,plan.config.timeout_seconds)
      // Exclude only the proven stopped interval, not the prior live runtime.
      // Fence the old controller token atomically without releasing ownership.
      const prior=task.claim!
      e.controlled.qualityRecovery={previousStarted:prior.started,previousHeartbeat:prior.heartbeat,
        activeMsCharged,resumedAt:now,verificationHash:digest(bytes),priorInvestigation:e.investigation}
      e.result.verification=verification
      task.elapsedMs+=activeMsCharged
      task.claim={...prior,token:randomUUID(),started:now,heartbeat:now}
      this.update(task,'verifying','Reviewed b403 writer checkpoint restored; quality-only continuation, no model retry.',now)
      return {token:task.claim.token,executionId:e.id,deadline:now+remaining}
    })
    try {
      return await this.verifyManagedQuality(b403Task,recovered.token,recovered.executionId,recovered.deadline,false)
    } catch(error) {
      return this.transaction(()=>{
        const {task,execution}=this.executionOwner(b403Task,recovered.token,recovered.executionId)
        execution.investigation=error instanceof Error?error.message:'Quality-only recovery stopped.'
        task.claim!.heartbeat=this.now()
        task.revision++
        this.save(task)
        return task
      })
    }
  }

  private fixtureRoot() {
    const temp = canonical(process.env.TEMP ?? '')
    const root = path.dirname(this.directory)
    assert(contains(temp, root) && path.dirname(root).toLowerCase() === temp.toLowerCase() &&
      /^factory-engine-[a-z0-9]+$/i.test(path.basename(root)) && path.basename(this.directory) === 'db',
    'FIXTURE_SCOPE', 'Fixture operations require a disposable test registry under Windows TEMP.')
    return root
  }

  protected beginFixtureExecution(id: string, input: { revision: number; owner: string; authHome: string; costReviewed?: boolean }) {
    return this.beginManagedExecution(id, input, false)
  }

  protected beginNativeAcceptance(id: string, input: { revision: number; owner: string; authHome: string; costReviewed?: boolean }) {
    assert(this.directory === path.join(native.control, 'db') && id === native.taskId && input.authHome === native.authHome,
      'ISOLATED_EXECUTION_UNSUPPORTED', 'The native claim is restricted to the approved disposable specimen.')
    return this.beginManagedExecution(id, input, true)
  }

  private beginManagedExecution(id: string, input: { revision: number; owner: string; authHome: string; costReviewed?: boolean },
    nativeWrite: boolean, approved?: { contractHash: string; requireSpecialist: boolean; verificationOnly?: boolean;
      schedulerToken?: string; signal?: AbortSignal }) {
    nonempty(input.owner)
    const fixture = nativeWrite ? null : this.fixtureRoot()
    return this.transaction(() => {
      if (fixture) assert(contains(fixture, canonical(input.authHome)), 'FIXTURE_SCOPE', 'Fixture authentication metadata must stay in the test directory.')
      const { task, project, plan, home, contract } = this.executionPreflight(id, input.authHome)
      if (task.queueApproval) {
        const queued = task.queueApproval
        assert(approved?.schedulerToken && !!approved.verificationOnly === !!queued.verificationOnly &&
          queued.contractHash === approved.contractHash && queued.workspaceRevision === plan.revision &&
          (task.runs.length > 0 || !queued.approvedContentsHash || queued.approvedContentsHash === plan.contentsHash) &&
          queued.authHome === home && queued.authIdentity === directoryIdentity(home) &&
          queued.owner === input.owner && queued.requireSpecialist === approved.requireSpecialist &&
          queued.costReviewed === input.costReviewed,
        'NATIVE_APPROVAL', 'The original queued contract, revision, specialist policy or authentication binding changed.')
        this.scheduledCost(contract, queued.costReviewed)
        assert(task.repairs <= contract.limits.max_repair_cycles,
          'LIMIT_EXHAUSTED', 'The originally approved repair budget is exhausted.')
        this.schedulerAdmission(approved.schedulerToken, approved.signal)
      }
      if (fixture) assert([project.root, plan.snapshot.cwd.path, plan.snapshot.artifacts.path, home]
        .every(target => contains(fixture, target)), 'FIXTURE_SCOPE', 'Fixture project and outputs must stay in the test directory.')
      assert(approved ? [controlled.operation,localOperation].includes(plan.policy) :
        plan.policy === (nativeWrite ? native.operation : 'structured-codex-probe'),
        'ISOLATED_EXECUTION_UNSUPPORTED', 'Execution claim does not match the approved scope.')
      if (nativeWrite && !approved) assert(task.request === native.prompt && task.runs.length === 0 && this.listTasks().length === 1,
        'ISOLATED_EXECUTION_UNSUPPORTED', 'Only the authorized task may claim the native specimen once.')
      const layout = plan.layout ?? native
      const specialists = contract.expertise.delegation.mode === 'conditional' &&
        contract.expertise.delegation.max_concurrent_agents === 2 ? 1 : 0
      if (approved) assert(process.platform === 'win32' && this.directory === path.resolve(controlled.controllerDb) &&
        project.validation.hash === approved.contractHash && (!approved.requireSpecialist || specialists === 1) &&
        !this.listTasks().some(other => other.claim) && task.request.length <= 6000,
      'NATIVE_APPROVAL', 'Approve the exact synthetic contract and use the main Windows registry with no active claims.')
      this.revision(task, input.revision)
      assert(task.state === 'ready', 'INVALID_TRANSITION', 'Only a ready task can execute.')
      assert(!this.listTasks(task.projectId).some(other => other.claim),
        'OWNERSHIP_CONFLICT', 'Project already has an active or unreconciled claim.')
      const validation = this.ready(task, input.costReviewed === true)
      assert(task.contractHash === validation.hash && validation.hash === project.validation.hash,
        'CONTRACT_CHANGED', 'Revalidate the contract before claiming execution.')
      const limits = validation.contract.limits
      const prior = task.runs.at(-1)?.execution
      const authKey = home.toLowerCase()
      assert(!this.listTasks().some(other => other.claim?.authHome === authKey), 'AUTH_HOME_IN_USE',
        'Another project owns this writable authentication home. Reconcile or use a separate isolated home.')
      let repairReserved = false
      if (prior) {
        assert(prior.contractHash === validation.hash, 'CONTRACT_CHANGED',
          'An execution retry must use the original contract and budget. Review a changed contract as a new task.')
        assert(prior.result && prior.result.outcome !== 'unreconciled', 'RUN_NOT_RECONCILED',
          'Resolve the prior execution before claiming a replacement.')
        if (approved) assert(prior.result.deterministicFailure === true && prior.result.effectsUncertain === false &&
          (approved.verificationOnly ? prior.result.outcome === 'verification-only' :
            plan.policy===localOperation && !approved.requireSpecialist ||
              prior.controlled?.development && task.repairs < prior.controlled.development.plan.max_repairs),
        'RUN_NOT_RECONCILED', 'Only a planned deterministic repair can replace the prior controlled execution.')
        if (task.runs.some(run => run.execution && run.execution.result?.outcome !== 'prelaunch-blocked')) {
          assert(task.repairs < limits.max_repair_cycles, 'LIMIT_EXHAUSTED', 'No execution retries remain.')
          task.repairs++
          repairReserved = true
        }
      }
      const now = this.now()
      const executionId = randomUUID()
      const directory = path.join(plan.snapshot.artifacts.path, executionId)
      assert(Number.isFinite(limits.max_run_seconds * 1000 - task.elapsedMs), 'LIMIT_EXHAUSTED', 'Invalid remaining budget.')
      task.claim = { owner: input.owner, token: randomUUID(), heartbeat: now, started: now, authHome: authKey }
      task.runs.push({ id: randomUUID(), owner: input.owner, startedAt: new Date(now).toISOString(),
        evidence: [], evidenceStart: 0, execution: {
          id: executionId, directory, contractHash: validation.hash!, contractRevision: validation.contract.contract_revision,
          schemaHash: plan.snapshot.schemaHash, workspaceRevision: plan.revision, workspaceContentsHash: plan.contentsHash,
          cliVersion: nativeWrite ? PINNED_VERSION : `fixture:${PINNED_VERSION}`, repairReserved, fixturePhase: 'prepared',
          ...(nativeWrite ? { initial: snapshot(layout, !!approved) } : {}),
          ...(approved ? { controlled: { authHome: home, specialists, requireSpecialist: approved.requireSpecialist,
            phases: [], development: prior?.controlled?.development } } : {})
        } })
      this.update(task, 'running', 'managed execution intent', now)
      this.#fixturePreparations.add(executionId)
      return { task, plan, deadline: Math.min(plan.config.timeout_seconds * 1000,
        limits.max_run_seconds * 1000 - task.elapsedMs) }
    })
  }

  private executionOwner(id: string, token: string, executionId: string) {
    const task = this.task(id)
    if (!(this.directory === path.join(native.control, 'db') && id === native.taskId) &&
        !(this.directory === path.resolve(controlled.controllerDb) && task.runs.at(-1)?.execution?.controlled)) this.fixtureRoot()
    this.own(task, token, this.now())
    const run = task.runs.at(-1)
    const execution = run?.execution
    assert(execution && execution.id === executionId, 'OWNERSHIP_CONFLICT', 'Execution identity changed.')
    return { task, run, execution }
  }

  protected fixtureExecutionProgress(id: string, token: string, executionId: string, identity: {executionId: string; pid: number; created: string} | null,
    stdoutBytes: number) {
    this.transaction(() => {
      const { task, execution } = this.executionOwner(id, token, executionId)
      assert(execution.fixturePhase === 'launch-intent', 'EXECUTION_IDENTITY', 'Fixture launch intent is required.')
      if (identity) {
        assert(identity.executionId === execution.id && (!execution.identity || isDeepStrictEqual(execution.identity, identity)),
          'PROCESS_IDENTITY', 'Launched process identity changed.')
        execution.identity = identity
      }
      execution.stdoutBytes = stdoutBytes
      task.claim!.heartbeat = this.now()
      task.revision++
      this.save(task)
    })
  }

  protected sealFixtureExecutionDirectory(id: string, token: string, executionId: string) {
    this.transaction(() => {
      const { task, execution } = this.executionOwner(id, token, executionId)
      assert(execution.fixturePhase === 'prepared' && this.#fixturePreparations.has(executionId),
        'EXECUTION_IDENTITY', 'An owned, unlaunched fixture preparation is required.')
      execution.directoryIdentity = directoryIdentity(execution.directory)
      execution.fixturePhase = 'launch-intent'
      this.save(task)
      this.#fixturePreparations.delete(executionId)
    })
  }

  private executionDirectoryMatches(execution: NonNullable<Run['execution']>) {
    try { return execution.directoryIdentity === directoryIdentity(execution.directory) } catch { return false }
  }

  finishExecution(..._blockedArguments: unknown[]): never {
    return requireIsolatedExecution()
  }

  protected abandonFixturePreparation(id: string, token: string, executionId: string) {
    return this.transaction(() => {
      const { task, execution } = this.executionOwner(id, token, executionId)
      assert(execution.fixturePhase === 'prepared' && this.#fixturePreparations.has(executionId),
        'LAUNCH_UNCERTAIN', 'No trusted unlaunched preparation exists. Ownership remains held.')
      execution.result = { outcome: 'prelaunch-blocked' }
      if (execution.repairReserved) task.repairs--
      execution.repairReserved = false
      const updated = this.update(task, 'blocked', 'Controller abandoned fixture before authorizing launch.', this.now())
      this.#fixturePreparations.delete(executionId)
      return updated
    })
  }

  protected finishFixtureExecution(id: string, token: string, executionId: string, capture: Capture | null) {
    return this.transaction(() => {
      const { task, run, execution } = this.executionOwner(id, token, executionId)
      assert(execution.fixturePhase === 'launch-intent', 'LAUNCH_UNCERTAIN', 'No fixture launch was authorized.')
      const now = this.now()
      const directorySafe = this.executionDirectoryMatches(execution)
      const outputDir = execution.controlled ? path.join(execution.directory, execution.controlled.phaseId!) : execution.directory
      const safeOutput = directorySafe && (!execution.controlled ||
        directoryIdentity(outputDir) === execution.controlled.phaseIdentity)
      let result: Record<string, unknown> = { outcome: 'unreconciled' }
      const projectInfo = execution.controlled ? this.lookup(task.projectId) : null
      if (capture && safeOutput) {
        const schema = artifactBytes(outputDir, 'response.schema.json')
        assert(digest(schema) === execution.schemaHash, 'EXECUTION_RESULT', 'The staged output schema changed.')
        result = assess(capture, outputDir, JSON.parse(schema.toString('utf8')), !!execution.initial, undefined,
          !!execution.controlled && execution.controlled.phase === 'write' && trustedNativeCapture(capture, outputDir),
          projectInfo?.validation.hash===execution.contractHash && projectInfo?.validation.contract.verification?.version===3)
      }
      execution.result = result
      const { identity, receipt } = safeOutput ? readTermination(outputDir) : { identity: null, receipt: null }
      const supervisorConfirmed = receipt && capture && (!execution.initial || trustedNativeCapture(capture, outputDir)) &&
        isDeepStrictEqual(capture.receipt, receipt)
      if (!supervisorConfirmed ||
          result.outcome === 'unreconciled' || result.effectsUncertain === true ||
          execution.identity && !isDeepStrictEqual(execution.identity, identity)) {
        if (identity && (!execution.identity || isDeepStrictEqual(execution.identity, identity))) execution.identity = identity
        if (supervisorConfirmed && execution.controlled?.phase === 'write' && receipt && safeOutput &&
          identity && isDeepStrictEqual(identity, capture?.identity) &&
          (!execution.identity || isDeepStrictEqual(execution.identity, identity))) {
          execution.controlled.stoppedWriterReceipt = receipt
        }
        execution.investigation = supervisorConfirmed
          ? 'Job termination confirmed. Execution effects require explicit reconciliation. Ownership remains held.'
          : 'Termination or execution outcome is uncertain. Ownership remains held.'
        task.revision++
        this.save(task)
        return task
      }
      execution.identity = identity!
      let verifiedWrite: { current: Manifest; effects: ReturnType<typeof verifyEffects> } | undefined
      const policy = projectInfo?.validation.contract?.controlled_native
      const layout = projectInfo ? controlled.controlledLayout(projectInfo.root, projectInfo.validation.contract) : native
      const scope = policy?.writes ?? native.scope
      if (execution.initial) {
        try {
          const currentSnapshot = snapshot(layout, !!execution.controlled)
          const current = currentSnapshot.work
          const effects = projectInfo?.validation.contract.verification?.version===3 ?
            directoryEffects(execution.initial.work,current,projectInfo.validation.contract.verification.write_directories) :
            verifyEffects(execution.initial.work, current, scope)
          result.workspaceEffects = effects
          assert(effects.violations.length === 0 && equivalentSource(execution.initial, currentSnapshot) &&
            isDeepStrictEqual(execution.initial.sibling, currentSnapshot.sibling) &&
            isDeepStrictEqual(execution.initial.scratch, currentSnapshot.scratch) &&
            execution.initial.controllerCanary === currentSnapshot.controllerCanary,
          'WORKSPACE_EFFECTS', 'Unexpected workspace, scratch, or protected checkout changes require investigation.')
          result.indexDrift = indexDrift(execution.initial, currentSnapshot)
          verifiedWrite = { current, effects }
        } catch (error) {
          result.effectsUncertain = true
          execution.investigation = error instanceof Error ? error.message : 'Workspace evidence is ambiguous.'
          task.revision++
          this.save(task)
          return task
        }
      }
      if (result.outcome === 'completed') {
        assert(receipt.exitCode === 0 && !receipt.terminated, 'EXECUTION_RESULT', 'Success requires a clean process receipt.')
        const project = this.lookup(task.projectId)
        assert(project.validation.status === 'valid' && project.validation.hash === execution.contractHash,
          'CONTRACT_CHANGED', 'Execution evidence does not match the current contract.')
        const plan = executionConfiguration(project.root, project.validation.contract)
        assert(isDeepStrictEqual(plan.snapshot, project.executionPaths) &&
          plan.revision === execution.workspaceRevision &&
          (execution.initial || plan.contentsHash === execution.workspaceContentsHash),
          'EXECUTION_PATH_CHANGED', 'Execution paths, Git HEAD or read-only workspace contents changed during the run.')
        assert(task.elapsedMs + Math.max(0, now - task.claim!.started) <=
          project.validation.contract.limits.max_run_seconds * 1000,
        'LIMIT_EXHAUSTED', 'Execution exceeded its cumulative task time budget.')
        let deterministicFailure = false
        if (verifiedWrite) {
          const { current, effects } = verifiedWrite
          const checks = policy ? policy.checks.map((check: { gate: string; path: string; sha256: string }) => ({
            gate: check.gate, passed: current[check.path] === check.sha256
          })) : [{ gate: native.gate, passed: exactBytesGate(artifactBytes(native.work, native.target), native.expected) }]
          const inlinePlanning=plan.policy===localOperation &&
            !usesLocalPlanning(project.validation.contract,execution.controlled?.requireSpecialist)
          if (policy && !inlinePlanning) assert(execution.controlled?.development, 'DEVELOPMENT_PLAN', 'Implementation needs completed planning evidence.')
          const passed = writeVerificationPassed(checks, policy, isDeepStrictEqual(effects.changes, native.scope))
          assert(isDeepStrictEqual(current, manifest(layout.work)),
            'WORKSPACE_EFFECTS', 'Worktree changed during deterministic verification.')
          const verification = { ...effects, checks, passed, contentsHash: digest(JSON.stringify(current)),
            executionId, contractHash: execution.contractHash, revision: plan.revision }
          writeFileSync(path.join(outputDir, 'verification.json'), JSON.stringify(verification) + '\n', { flag: 'wx' })
          result.verification = verification
          if (passed && policy && project.validation.contract.verification && execution.controlled) {
            const planning = task.runs.map(entry => entry.execution).findLast(entry =>
              entry?.contractHash === execution.contractHash && entry.workspaceRevision === execution.workspaceRevision &&
              entry.controlled?.phases[2]?.phase === 'plan' &&
              isDeepStrictEqual(entry.controlled.development, execution.controlled!.development))
            const planner = planning?.controlled?.phases[2]?.result as { finalHash?: string } | undefined
            assert(supervisorConfirmed && (inlinePlanning || planning && planner?.finalHash), 'RECOVERY_EVIDENCE',
              'Writer checkpoint lacks trusted planning or termination.')
            execution.controlled.writerCheckpoint = {
              receipt, verificationHash: digest(artifactBytes(outputDir, 'verification.json')),
              ...(planning && planner?.finalHash ? {plannerHash:planner.finalHash,planningExecutionId:planning.id}:{}),
              writerDirectory: directoryIdentity(outputDir),
              budgetMs: Math.min(plan.config.timeout_seconds * 1000,
                project.validation.contract.limits.max_run_seconds * 1000 - task.elapsedMs),
              chargedMs: 0, repairs: task.repairs
            }
            task.claim!.heartbeat = now
          }
          const artifact = path.relative(path.dirname(execution.directory), path.join(outputDir, 'verification.json')).replaceAll('\\', '/')
          for (const check of checks) run.evidence.push({ ...check, passed: !!passed, artifact })
          if (!passed) {
            result.deterministicFailure = true
            deterministicFailure = true
          }
        } else {
          run.evidence.push({ gate: plan.config.result_gate ?? 'schema', passed: true, artifact: `${execution.id}/final.json` })
        }
        // Persist the complete writer handoff and evidence in the SAME
        // transaction as the verifying transition. Returning a mutated task
        // after an earlier save loses verification on the next SQLite read.
        this.update(task, 'verifying', 'Process completed with a verified receipt.', now)
        if (deterministicFailure) return this.update(task, 'failed', 'Deterministic byte verification failed.', now)
        if (project.validation.contract.verification) return task
        return this.update(task, 'succeeded', 'Structured output and terminal event verified.', now)
      }
      return this.update(task, result.outcome === 'cancelled' ? 'cancelled' : 'failed',
        String(result.outcome), now)
    })
  }

  reconcileExecution(id: string, revision: number, effectsReviewed: boolean, reason: string) {
    return this.transaction(() => {
      const task = this.task(id)
      this.revision(task, revision)
      const run = task.runs.at(-1)
      const execution = run?.execution
      assert(execution && task.claim && this.now() - task.claim.heartbeat >= 30_000,
        'CLAIM_NOT_STALE', 'Reconcile only an interrupted managed execution after its claim becomes stale.')
      // The controlled planner stores controller-observed termination BEFORE
      // evaluating the plan. Only that durable observation (not a receipt
      // file alone) may support reconciliation of a stopped read-only plan.
      if (process.platform === 'win32' && this.directory === path.resolve(controlled.controllerDb) &&
          effectsReviewed === true && typeof reason === 'string' && reason.trim() && reason.length <= 1000 &&
          task.state === 'running' && execution.initial && execution.controlled &&
          execution.result?.outcome === 'unreconciled' && this.executionDirectoryMatches(execution)) {
        const c = execution.controlled
        const last = c.phases.at(-1)
        if (c.phase === 'plan' && !c.development && last?.id === c.phaseId &&
            stoppedReadOnlyPlan(c.phases, c.phaseId)) {
          const directory = path.join(execution.directory, c.phaseId!)
          const evidence = last.result as any
          const observed = directoryIdentity(directory) === c.phaseIdentity ? readTermination(directory) : null
          const project = this.lookup(task.projectId)
          if (observed?.receipt && observed.receipt.exitCode === 0 && observed.receipt.reason === 'exited' &&
              isDeepStrictEqual(observed.identity, evidence.identity) &&
              (!evidence.receipt || isDeepStrictEqual(observed.receipt, evidence.receipt)) &&
              project.validation.status === 'valid' && project.validation.hash === execution.contractHash) {
            const layout = controlled.controlledLayout(project.root, project.validation.contract)
            const current = snapshot(layout)
            let postTerminationIndexReview: unknown
            const unchanged = sameWorkspace(execution.initial, current)
            if (!unchanged && legacyB401Identity(task.id, task.projectId, execution)) {
              // The historical controller had recorded exact equality after
              // the drained process. This special review checks later drift
              // without claiming unrecorded historical index semantics.
              try {
                const config = executionConfiguration(project.root, project.validation.contract)
                assert(isDeepStrictEqual(config.snapshot, project.executionPaths) &&
                  config.revision === execution.workspaceRevision && config.contentsHash === execution.workspaceContentsHash,
                  'INDEX_EVIDENCE', 'Historical Git binding or workspace changed.')
                postTerminationIndexReview = reviewLegacyIndex(layout, execution.initial, current, execution.workspaceRevision!)
              } catch { /* leave ownership held if any evidence is missing */ }
            }
            if (unchanged || postTerminationIndexReview) {
              execution.result = { outcome: 'planning-failed-reviewed', effectsReviewed: true, effectsUncertain: false,
                priorOutcome: execution.result.outcome, planningOutcome: evidence.outcome,
                ...(postTerminationIndexReview ? { postTerminationIndexReview } : { indexDrift: indexDrift(execution.initial, current) }) }
              execution.investigation = `Read-only planning failed; controller-observed termination and ${postTerminationIndexReview ? 'post-termination index review' : 'protected workspace equality'} verified. Operator review: ${reason}`
              return this.update(task, 'failed', execution.investigation, this.now())
            }
          }
        }
      }
      // A stopped writer is not a successful writer checkpoint. Review only
      // controller-observed timeouts, never a receipt supplied by itself.
      if (process.platform === 'win32' && this.directory === path.resolve(controlled.controllerDb) &&
          effectsReviewed === true && typeof reason === 'string' && reason.trim() && reason.length <= 1000 &&
          task.state === 'running' && execution.initial && execution.controlled?.phase === 'write' &&
          execution.result?.outcome === 'timeout' && this.executionDirectoryMatches(execution)) {
        let validated: {review: ReturnType<typeof reviewedWriterTimeout>; chargedMs: number} | undefined
        try {
          const c = execution.controlled
          const directory = path.join(execution.directory, c.phaseId!)
          assert(directoryIdentity(directory) === c.phaseIdentity, 'RECOVERY_EVIDENCE', 'Writer directory was replaced.')
          const observed = readTermination(directory)
          const project = this.lookup(task.projectId)
          assert(project.validation.status === 'valid' && project.validation.hash === execution.contractHash,
            'CONTRACT_CHANGED', 'Original approved contract changed.')
          const config = executionConfiguration(project.root, project.validation.contract)
          assert(config.layout && isDeepStrictEqual(config.snapshot, project.executionPaths) &&
            config.revision === execution.workspaceRevision, 'RECOVERY_EVIDENCE', 'Workspace identity or Git revision changed.')
          const current = snapshot(config.layout)
          const review = reviewedWriterTimeout(execution, observed, current, project.validation.contract.controlled_native.writes,
            config.layout.writeDirectories)
          assert(sameWorkspace(current, snapshot(config.layout)), 'WORKSPACE_EFFECTS', 'Workspace changed during review.')
          const chargedMs = Math.max(task.claim.heartbeat - task.claim.started, Number(execution.result.elapsedMs),
            project.validation.contract.limits.max_run_seconds * 1000 - task.elapsedMs, 0)
          assert(Number.isSafeInteger(chargedMs), 'LIMIT_EXHAUSTED', 'Missing active time evidence.')
          validated = {review, chargedMs}
        } catch { /* missing or altered evidence cannot release the claim */ }
        if (validated) {
          const {review, chargedMs} = validated
          execution.result = { ...execution.result, outcome: 'timeout-reviewed', priorOutcome: 'timeout',
            originalEffectsUncertain: true, effectsReviewed: true, effectsUncertain: false, deterministicFailure: false,
            timeoutReview: { ...review, chargedMs, reason } }
          execution.investigation = 'Timed-out writer reconciled as failed after explicit effects review. No success or retry authorized.'
          // Do not charge overnight operator waiting, and do not refund the
          // remaining approved time or repair reservation for this timeout.
          return this.update(task, 'failed', execution.investigation, this.now(), chargedMs)
        }
        // Keep the authenticated historical observation intact if a review
        // cannot yet be substantiated; it must remain possible to review later.
        return task
      }
      if (process.platform === 'win32' && this.directory === path.resolve(controlled.controllerDb) &&
          effectsReviewed === true && typeof reason === 'string' && reason.trim() && reason.length <= 1000 &&
          task.state === 'running' && execution.initial && execution.controlled?.phase === 'write' &&
          execution.result?.outcome === 'process-failed' && task.queueApproval && !task.queueApproval.verificationOnly &&
          this.executionDirectoryMatches(execution)) {
        let validated: {workHash: string; chargedMs: number} | undefined
        try {
          const c = execution.controlled
          const approval = task.queueApproval
          const project = this.lookup(task.projectId)
          const contract = project.validation.contract
          assert(project.validation.status === 'valid' && contract.verification?.version === 3 &&
            contract.contract_revision === execution.contractRevision &&
            project.validation.hash === execution.contractHash && task.contractHash === execution.contractHash &&
            approval.contractHash === execution.contractHash && approval.workspaceRevision === execution.workspaceRevision &&
            approval.authHome === c.authHome && approval.authHome.toLowerCase() === task.claim.authHome,
          'RECOVERY_EVIDENCE', 'The original scheduled project authorization changed.')
          const config = executionConfiguration(project.root, contract)
          const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
          assert(config.policy === localOperation && config.layout && isDeepStrictEqual(config.snapshot, project.executionPaths) &&
            config.revision === execution.workspaceRevision && config.contentsHash === execution.workspaceContentsHash &&
            config.snapshot.schemaHash === execution.schemaHash && uuid.test(execution.id) && uuid.test(c.phaseId ?? '') &&
            execution.directory === path.join(config.snapshot.artifacts.path, execution.id),
          'RECOVERY_EVIDENCE', 'The registered executable workspace or run identity changed.')
          const directory = path.join(execution.directory, c.phaseId!)
          assert(directoryIdentity(directory) === c.phaseIdentity, 'RECOVERY_EVIDENCE', 'Writer directory was replaced.')
          verifyEarlyWriterExit(execution, readTermination(directory))
          assert(digest(artifactBytes(directory, 'response.schema.json')) === execution.schemaHash &&
            artifactBytes(directory, 'events.jsonl').equals(Buffer.from('\n')) &&
            artifactBytes(directory, 'final.json').length === 0,
          'RECOVERY_EVIDENCE', 'Retained writer artifacts do not match the no-output observation.')
          const current = snapshot(config.layout)
          assert(sameWorkspace(execution.initial, current) && sameWorkspace(current, snapshot(config.layout)),
            'WORKSPACE_EFFECTS', 'The worktree or a protected snapshot changed.')
          const chargedMs = Math.max(task.claim.heartbeat - task.claim.started, Number(execution.result.elapsedMs))
          assert(Number.isSafeInteger(chargedMs) && chargedMs >= 0, 'RECOVERY_EVIDENCE', 'Invalid active runtime evidence.')
          validated = {workHash: digest(JSON.stringify(current.work)), chargedMs}
        } catch { /* missing or altered evidence cannot release the claim */ }
        if (validated) {
          const now = this.now()
          execution.result = { ...execution.result, originalEffectsUncertain: true, effectsReviewed: true,
            effectsUncertain: false, deterministicFailure: false, stoppedWriterReview: {
              ...validated, taskId: id, projectId: task.projectId, runId: run!.id, executionId: execution.id,
              revision, at: new Date(now).toISOString(), reason: reason.trim()
            } }
          execution.investigation = 'Early writer exit reconciled as failed after explicit effects review. No retry authorized.'
          return this.update(task, 'failed', execution.investigation, now, validated.chargedMs)
        }
      }
      execution.investigation = 'No authenticated supervisor channel or sufficient persisted observation and reviewed effects are available. Worker artifacts cannot release ownership.'
      task.revision++
      this.save(task)
      return task
    })
  }

  protected reconcileFixtureExecution(id: string, revision: number, capture: Capture | null,
    effectsReviewed: boolean, reason: string) {
    this.fixtureRoot()
    return this.transaction(() => {
      const task = this.task(id)
      this.revision(task, revision)
      const execution = task.runs.at(-1)?.execution
      assert(execution && task.claim && this.now() - task.claim.heartbeat >= 30_000,
        'CLAIM_NOT_STALE', 'Reconcile only an interrupted managed execution after its claim becomes stale.')
      const { identity, receipt } = this.executionDirectoryMatches(execution)
        ? readTermination(execution.directory) : { identity: null, receipt: null }
      if (execution.fixturePhase !== 'launch-intent' || !receipt || !capture ||
          !isDeepStrictEqual(capture.receipt, receipt) || effectsReviewed !== true || !reason?.trim() ||
          execution.identity && !isDeepStrictEqual(execution.identity, identity)) {
        execution.investigation = 'Matching termination receipt and reviewed effects are required. Claim retained.'
        task.revision++
        this.save(task)
        return task
      }
      execution.identity = identity!
      if (!receipt.resumed && execution.repairReserved) task.repairs--
      execution.repairReserved = false
      execution.result = { outcome: receipt.resumed ? 'interrupted' : 'prelaunch-blocked', exitCode: receipt.exitCode,
        effectsReviewed: true, priorOutcome: execution.result?.outcome }
      execution.investigation = `Process tree reconciled. Operator review: ${reason}`
      return this.update(task, 'blocked', execution.investigation, this.now())
    })
  }
}
