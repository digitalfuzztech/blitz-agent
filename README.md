# Blitz Agent development factory

Blitz Agent provides guided local development through its project registry, persistent SQLite scheduler and pinned Windows Codex adapter. Dependency-free Node.js and React/Vite have passed integrated live acceptance. Next.js static export has passed non-model acceptance. Use the pinned JetBrains Node 24.13.0 runtime and one managed execution at a time. Factory setup requires no package installation. See the [operator guide](docs/operator-guide.md) and [project status report](docs/project-status-report.md).

The optional [graphical workspace](docs/graphical-workspace.md) uses React and TypeScript over the same local controller. The graphical bundle has its own locked dependencies and starts on loopback with `npm run web` after building it.

```powershell
npm test
node src/cli.ts schema
node --import ./tests/support/no-codex.mjs tests/audit-project-status.ts
```

`test:unit`, `test:mock` and `test:supervisor` are the explicitly safe test categories. The subprocess allowlist and fixed mock worker exclude Codex entirely. `test:codex-capability`, `test:live-ai` and `test:isolation` are disabled categories pending operator approval and a verified execution boundary.

The `schema` command emits the full JSON Schema for `factory.project.json`. Two examples are in [the controlled validation plan](docs/controlled-validation-plan.md). Use your own paths, project ID and references in an authorized project. The schema checks shape and types. The validator also checks identifiers, links, local references, permission declarations and budgets. A valid contract can still require task-specific approvals.

## Controlled workflow

### Trusted local projects

Use the same CLI from the PhpStorm terminal. Guided onboarding identifies supported standalone JavaScript and TypeScript packages and proposes matching offline checks from the local installation.

```powershell
node src/cli.ts project onboard <path>
node src/cli.ts project new <new-path>
node src/cli.ts project new <empty-or-new-path> --react
node src/cli.ts project verify <project-id>
node src/cli.ts develop <project-id> "Describe the change and its acceptance criteria"
node src/cli.ts project status <project-id>
node src/cli.ts queue status
node src/cli.ts task delivery <task-id>
node src/cli.ts task preview <task-id>
node src/cli.ts task review-guided <task-id>
```

Choose `onboard` for an existing project or `new` for a Node starter. Review the files, write directories, commands and budget printed by the prompt. Blitz creates and registers a disposable copy and Git worktree, leaving the source project intact. For each development task, review the scope and choose `run` or `enqueue`. The terminal accepts the dedicated temporary authentication-home path as input or from the session's `BLITZ_AUTH_HOME`. The scheduler holds one active claim. A stale claim with unresolved effects blocks dispatch.

`project verify <project-id>` runs permission diagnostics and reviewed gates without a model request. Existing local dependencies can be reused. For a reviewed public npm lockfile, onboarding can offer `registry` and show the lock digest before approval. This runs `npm ci` in a separate disposable directory with isolated npm configuration, a private cache, and lifecycle scripts disabled. Frozen provisioning for other lock formats, private registry credentials, shell scripts and linked workspaces remain outside this path.

Package commands run under MXC against a disposable copy of the verified snapshot with read-only dependencies and offline access. Common build outputs are hashed and rechecked at review. If a package snapshot lacks passing preflight evidence, `develop` automatically runs approved non-model verification before submitting the writer. On new guided contracts the planner selects relevant approved skills and may use one read-only specialist if authorized. The writer and repair gates keep the existing ownership and budget controls.

For a static export, define the browser route, two viewports and interaction assertions in a reviewed `blitz.browser.json`. Use `approve-browser` at onboarding to authorize the host-side Edge gate for that trusted project. A regular `approve` leaves the browser gate held. The existing Job Object supervisor runs the fixed verifier and serves hash-verified export files on an ephemeral loopback port. Edge uses its normal renderer protections, a disposable profile, a loopback-only HTTP proxy, and a request policy limited to the export origin. Codex, builds and project commands stay under MXC. This gate is for trusted static application output and provides browser-level controls without whole-process isolation. React/Vite and Next.js static exports passed non-model acceptance. Server-rendered runtime verification remains unsupported. See the [package preflight evidence](docs/project-status-report.md#package-project-preflight).

Use `skill discover <checkout>` to list candidates from a pinned local GitHub checkout and `skill import <checkout> <original-project-root>` to review and install one. Approval imports only the selected Markdown and records provenance. Choose the reviewed candidates during onboarding and inspect the registered revisions with `skill list <project-id>`.

`task review-effects <task-id>` is the guarded operator path for an eligible stopped execution. Inspect its retained evidence before making an explicit effects decision. A reviewed timeout can close as failed. A successful writer checkpoint uses the existing quality-only continuation.

Milestone 4 adds approved synthetic quality gates to the same workflow. A contract's `verification` section binds JSON fixture data and expected values to the fixed `factory-node-verifier` executable binding. Commands take exactly one reviewed argument: `build` (validate data and render static HTML), `test` (expected values), or `browser` (fixed disclosure renderer, interaction and layout). The verifier parses the project input as data. Browser checks use pinned Edge in a temporary profile with objective assertions and PNG evidence. The existing b403 managed acceptance completed after a reviewed quality-only recovery (no additional model requests); historical b401 and b402 remain failed after reviewed recovery. See [Milestone 4 closeout](docs/milestone-4-closeout.md) for the actual evidence. See the [execution report](docs/execution-engine-report.md).

Optional `skill_catalogue` entries index provenance, approval status, revision, integrity, scope, compatibility, and permissions. The controller explicitly copies selected approved instructions into the writer input. It does not attest that the native skill picker was used.

Use `node src/cli.ts workflow verify <project-id> <approved-input.json>` for an explicitly approved non-model verification task. It uses the same native diagnostics, gate supervisor, durable evidence and ownership rules. Retrying a safely failed verification requires the same task ID and consumes the task's repair budget.

Managed delegation requires a targeted V1 wait with the spawned child's completed status. `node tests/run-quality-tool-preflight.ts` exercises the final quality tools and approved skill material with no model request or registry claim. Historical b401 and b402 claims were released through reviewed recovery, not by changing the original failed outcomes. Paired Code Mode exec metadata without projected child activity is accepted only in the authenticated managed synthetic path; this is not a complete nested-tool audit.

For an explicitly approved synthetic project, register its Git source and worktree with a `controlled_native` v1 contract. The current supported layout is `.factory-tmp/native-test-*/`, with separate `source`, `worktrees`, `controller`, `sibling` and `scratch` directories. The contract lists existing files approved for edits and required SHA-256 gates. Keep the dedicated temporary Codex home outside the project.

```powershell
node src/cli.ts workflow run <project-id> <approved-input.json>
```

The input supplies a unique `id`, `request`, `owner`, `mode: "controlled-native"`, the reviewed `approvedContractHash`, and the isolated `authHome`. Set `costReviewed: true` after reviewing unavailable monetary cost data. Optionally set `requireSpecialist: true` when the acceptance requires actual native specialist completion. Keep the input outside the model’s sandbox roots.

The command performs MXC diagnostics and a read-only planning turn before permitting a separate write turn with delegation disabled. The stored plan includes dependency order, specialist evidence and approved references. The supported deterministic gates verify exact bytes without launching arbitrary project commands. The default test suite never makes a model request. Historical specimens `a831` and `a832` stopped at the specialist evidence gate and remain preserved as failed, reviewed attempts. Specimen `a833` completed the read-only specialist handoff, single-writer implementation, deterministic gate and claim release. See the [Milestone 3 closeout](docs/milestone-3-closeout.md). See the [execution report](docs/execution-engine-report.md).

## Scheduled work

```powershell
node src/cli.ts queue add <project-id> <approved-input.json>
node src/cli.ts queue status
node src/cli.ts scheduler run [maxTasks]
node src/cli.ts scheduler stop
```

`queue add` uses the same approval input as `workflow run`. Include `costReviewed: true` for the current unavailable monetary telemetry and use a dedicated auth home directly under Windows Temp. The submission atomically binds the task to the approved contract digest, Git revision and authentication directory identity. Approval stays private to the local registry. Queue status reports dependencies, ownership, verification evidence and recorded token observations without lease or claim tokens.

`scheduler run` is a foreground dispatch command that may start approved model work. It processes one task at a time in creation order among eligible tasks, breaking ties by task ID. Its batch defaults to 20 and permits 1–100 attempts. It exits when the batch finishes, there is no eligible work or an active hold prevents progress. A stop request from another terminal drains the current task and stops further dispatch. Ctrl+C requests cancellation through the existing supervisor. Inspect the final task status for any retained hold.

After restart, an eligible stale scheduled writer can continue through the existing quality-only recovery. An ambiguous gate retains its claim. Review uses `task review`. An independent eligible task may proceed while another waits for review. A rejection or failed prerequisite keeps its dependents ineligible. One live scheduled workflow passed within the approved synthetic Windows scope. Future live work requires its own operator approval. See the [acceptance evidence](docs/project-status-report.md#scheduled-live-acceptance).

## Registry and tasks

Run from the factory checkout. Substitute an authorized project root when onboarding is approved. The first registration or other state-changing command initializes `.factory-state/factory.sqlite`. Status, delivery and preview commands open the existing database read-only. Keep the registry local, private to authorized factory operators and outside registered project roots.

| Command after `node src/cli.ts` | Effect |
| --- | --- |
| `schema` | Print JSON Schema version 1 |
| `project add <root> [id]` | Register a canonical root and read its contract. An absent contract returns `incomplete` and preserves the assigned ID for adding to the file later |
| `project list` | List active registrations |
| `project get <id>` | Reload the contract with a `valid`, `invalid` or `incomplete` result and details |
| `project remove <id>` | Retire a registration when its tasks are terminal. Preserve its ID, history and all project files |
| `task add <input.json>` | Create a queued task |
| `task list [project-id]`, `task get <id>` | Read task state, runs and evidence references |
| `task transition <id> <input.json>` | Perform a guarded lifecycle transition |
| `task claim <id> <input.json>` | Claim a ready task and receive its run ID and ownership token |
| `task heartbeat <id> <input.json>` | Refresh a claim before its 30-second stale threshold |
| `task stale`, `task recover <id> <input.json>` | Flag stale claims and release one to blocked after explicit reconciliation |
| `task execute <id> <input.json>` | Run an existing task only with the approved controlled-native mode and original contract digest |
| `task reconcile <id> <input.json>` | Review a stale managed attempt. Release is limited to recognized cases with persisted controller observations and reviewed effects |
| `task resume-quality <id> <input.json>` | Continue a stale verifying run from its trusted writer checkpoint. Execute only remaining approved gates |
| `task review <id> <input.json>` | Approve or reject a managed result at its current review revision |

Use `-` instead of an input file to read JSON from stdin. Standard output carries the result. Errors include a code and message on stderr and exit with status 1.

Example task input for an already registered project:

```json
{
  "projectId": "example-project",
  "request": "Review the existing build",
  "acceptance": ["Confirm the required build gate"],
  "dependencies": []
}
```

The task ID is generated unless you supply `id`. Dependencies must already exist in the same project. This ordering and immutable dependency lists prevent cycles. Use the current `revision` from task output for each mutation. Keep claim tokens within the operator boundary.

- Move to ready with `{"revision":0,"to":"ready","reason":"Inputs verified","costReviewed":true}`. Set `costReviewed` only after an operator reviews unavailable cost telemetry. A claim uses `revision`, `owner` and the same cost review flag when required.
- For manual tasks, use `revision`, `token`, `to` and `reason` for active transitions. Supply evidence as `[{"gate":"build","passed":true,"artifact":"build.json"}]`. Evidence paths are relative artifact references supplied by the operator. Leaving an active state requires `executionStopped: true`. Manual success requires explicit `reviewed: true` and passing required gates.
- Recovery uses `revision`, `executionStopped: true` and a `reason` documenting how prior work and side effects were reconciled. Leave the claim in place if the operator cannot determine what happened. A recovered task returns to blocked and must pass readiness again.

## Execution status and recovery

For managed recovery or review, read the current task with `node src/cli.ts task get <id>`. Use its `projectId` and current `revision`, the last run's `id` as `runId`, and that run's `execution.id` as `executionId` in the input JSON. The review input uses the revision returned after any continuation.

```powershell
node src/cli.ts task resume-quality <id> <checkpoint.json>
node src/cli.ts task review <id> <review.json>
```

For review, also supply `decision` as `approve` or `reject`, a `reviewer` name and a `reason`. Operator access to the local registry is the identity boundary. Approval revalidates the original contract, snapshot and required gate evidence. Rejection records the decision and blocks the task for explicit revalidation. Neither command starts a model session. See [workflow](docs/workflow.md) for checkpoint eligibility.

The public CLI reports `isolated-execution-unsupported` and refuses production execution. `npm test` exercises managed state with fixtures. The shared Windows supervisor assigns a process to a Job Object at creation, monitors an independent deadline and controller heartbeat, and emits a receipt after the job drains. Production retains claims even when a worker-writable receipt looks valid. The fixed native write specimen uses the managed lifecycle and a one-shot launch seal in a control directory denied to sandboxed commands. Its result and remaining blocker are in the [execution engine report](docs/execution-engine-report.md).

Add an optional `execution` object to the project contract before registration. Its fields are `tool_id`, absolute `cwd`, `sandbox: "read-only"`, `approval: "never"`, `timeout_seconds`, `schema_file` and `result_gate`. The tool binding must declare kind `codex-cli`, the pinned absolute launcher, version `0.180.0`, status `verified` and permitted operation `structured-codex-probe`. Declare the same allowed operation in the contract's security section, use the ChatGPT provider `https://chatgpt.com`, and leave project secrets, remote integrations and unverified prerequisites out of the probe. Use a pre-existing artifact root with a separate writable allocation. The response schema is a small JSON file at the project root using the supported strict object subset.

Use task acceptance `["structured-output:schema"]` when `result_gate` is null. For an explicitly bound structured-output procedure gate, use `["structured-output:<gate-id>"]`. Other required quality gates need a separate verified runner.

```powershell
node src/cli.ts task get probe-task
node src/cli.ts task execute probe-task execution-input.json
node src/cli.ts task stale
node src/cli.ts task reconcile probe-task reconciliation-input.json
```

The execution command refuses unsupported modes. The b403 quality continuation remains a historical specimen-bound recovery. Generic continuation uses a verified writer checkpoint for eligible managed runs. Ambiguous interruptions retain ownership for investigation. Receipt files and an operator effects assertion do not authenticate historical termination. Missing identity, files or directories do not refund a repair reservation.

Artifacts contain the final JSON, sanitized JSONL summaries, a separate sanitized diagnostics log, and process identity and termination records. The digest comes from the same bytes used for schema and event validation. SQLite records the contract hash, execution ID, Git HEAD when applicable, and a bounded digest of working-tree contents at execution and verification. Git snapshots cover tracked and untracked nonignored files, including uncommitted edits. Operator-supplied gate booleans apply to the separate manual bookkeeping workflow.

Use local storage and an authorized operator account. Within one registry, durable claims serialize use of the same canonical temporary authentication home across projects. The database lock covers that registry. External clients and other databases have separate ownership. The tested MXC policy applies to sandboxed commands. Job Objects supervise lifetime. Hard monetary caps, arbitrary build/test execution and client use remain outside the verified scope.
