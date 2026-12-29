# Controlled validation plan

Date: 2026-12-28. Architecture remains frozen. Read `AGENTS.md`, all five foundation documents and `capability-validation.md`. This document finalizes the proposed contract shape and designs validation; it creates no registry, runtime or registered project.

## Contract conventions

Each future project has `factory.project.json`. Both complete examples below are fictional: roots, repositories, skills, versions, commands, procedures and baselines are design inputs, not installed assets or grants of permission. They must fail execution readiness until references, capabilities and authorizations are verified. A contract can be structurally valid while unready to run.

Use the field types from the capability report, with these refinements:

- JSON version 1; reject unknown fields in a future formal JSON Schema. IDs are unique within their scope; references must resolve before readiness. Stack version constraints describe intended compatibility, not installation instructions.
- `network_policy` specifies default access, loopback bindings and approved remote purposes. Model-provider traffic is separate from application/tool traffic; destinations must be resolved before execution. Browser matrix entries specify engine/channel policy, viewport and scenarios; record actual versions in each run.
- `security.write_roots` are authorization ceilings. Work may write only its resolved execution root and namespaced state/artifact roots, never sibling worktrees. Resource allocation is exclusive and recorded per run; a naming rule alone is not isolation enforcement.
- Worktree mode keeps the source checkout read-only; `commands.cwd` resolves relative to the run's execution root. Worktree creation requires separate repository permission. Factory policy is explicitly supplied to outside projects; it is not assumed inherited from this workspace.
- Skill revisions and catalogue references are mandatory. `conditional` delegation is permission to consider a bounded specialist, not a requirement to spawn one. Agent limits include the orchestrator.
- Cost caps cover all attempts and delegates for a task, and all runs within the project period. Estimates cannot enforce a hard monetary cap. Human review is required before a run when measurement is unavailable.
- `max_run_seconds` bounds each run and, for version 1, the cumulative active execution time of its task across retries. Recovery cannot reset repair, time or cost counters. Retention starts at terminal completion; holds override deletion.

### Example A: premium business website

Proposed filename: `factory.project.json` in the fictional project root.

```json
{
  "schema_version": 1,
  "contract_revision": "example-business-1",
  "project": {
    "id": "example-premium-business",
    "name": "Example Premium Business",
    "root": "D:/FactoryExamples/premium-business",
    "repository": {"vcs": "git", "remote_identity": "urn:example:repository:premium-business", "base_ref": "main"}
  },
  "purpose": {
    "type": "premium-business-website",
    "objectives": ["Present services with refined typography", "Generate qualified enquiries"],
    "deliverables": ["Responsive static pages", "Accessible enquiry link", "Approved visual baselines"],
    "exclusions": ["Payments", "Customer accounts", "Production deployment"]
  },
  "stack": {
    "status": "selected",
    "components": [
      {"name": "Astro", "version_constraint": ">=5 <6", "role": "static rendering"},
      {"name": "TypeScript", "version_constraint": ">=5 <6", "role": "type checking"},
      {"name": "CSS", "version_constraint": null, "role": "responsive presentation"}
    ],
    "prerequisites": ["Compatible Node runtime pinned by project", "Reviewed lockfile and preinstalled dependencies"]
  },
  "instructions": {
    "project_files": ["AGENTS.md"],
    "architecture_files": ["docs/architecture.md", "docs/qa.md"],
    "factory_policy_ref": "urn:example:factory:AGENTS.md",
    "factory_policy_revision": "foundation-1"
  },
  "capabilities": [
    {"id": "static-build", "required": true, "status": "unknown", "evidence_ref": null, "verification_date": null},
    {"id": "browser-visual-qa", "required": true, "status": "unconfigured", "evidence_ref": null, "verification_date": null}
  ],
  "expertise": {
    "skills": [
      {"id": "example-accessible-ui-review", "scope": "shared", "revision": "example-1", "catalogue_ref": "urn:example:catalogue:accessible-ui", "required": true},
      {"id": "example-business-brand", "scope": "project", "revision": "example-1", "catalogue_ref": "urn:example:catalogue:business-brand", "required": true}
    ],
    "delegation": {"mode": "conditional", "max_concurrent_agents": 2, "selection_criteria": ["Independent accessibility review justified by task scope"]}
  },
  "tools": [
    {"id": "npm", "kind": "local-command", "executable_or_integration_ref": "npm.cmd", "version": null, "status": "unknown", "permitted_operations": ["run reviewed build and QA scripts"]},
    {"id": "browser", "kind": "browser-test", "executable_or_integration_ref": "project Playwright runner", "version": null, "status": "unconfigured", "permitted_operations": ["localhost navigation", "screenshots", "accessibility checks"]}
  ],
  "commands": [
    {"id": "build", "executable": "npm.cmd", "args": ["run", "build"], "cwd": ".", "timeout_seconds": 180, "environment_refs": []},
    {"id": "qa", "executable": "npm.cmd", "args": ["run", "qa:business"], "cwd": ".", "timeout_seconds": 300, "environment_refs": ["run-local-http-port"]}
  ],
  "quality": {
    "gates": [
      {"id": "build", "required": true, "command_ref": "build", "procedure_ref": null, "pass_criteria": "Exit 0; zero type/build errors", "evidence_required": ["exit status", "build log"]},
      {"id": "browser", "required": true, "command_ref": "qa", "procedure_ref": null, "pass_criteria": "All navigation and keyboard scenarios pass; zero serious/critical accessibility findings; zero horizontal overflow; local lab LCP <= 2500 ms and CLS <= 0.1 over three cold runs", "evidence_required": ["test report", "accessibility report", "performance samples", "screenshots"]},
      {"id": "visual", "required": true, "command_ref": null, "procedure_ref": "docs/qa.md#business-visual", "pass_criteria": "Named project-owner reviewer approves every matrix viewport against versioned baselines; zero unresolved layout or branding defects", "evidence_required": ["baseline revision", "comparison images", "reviewer signoff"]}
    ],
    "browser_matrix": [
      {"engine": "chromium", "channel_policy": "project lockfile", "viewport": {"width": 1440, "height": 900}, "scenarios": ["services navigation", "keyboard enquiry", "cold load"]},
      {"engine": "webkit", "channel_policy": "project lockfile", "viewport": {"width": 390, "height": 844}, "scenarios": ["mobile navigation", "reduced motion", "enquiry link"]}
    ],
    "visual_baseline_ref": "qa/baselines/business-v1",
    "baseline_approver": "project-owner"
  },
  "security": {
    "read_roots": ["D:/FactoryExamples/premium-business", "D:/FactoryExamples/worktrees/premium-business"],
    "write_roots": ["D:/FactoryExamples/worktrees/premium-business", "D:/FactoryExamples/state/premium-business", "D:/FactoryExamples/artifacts/premium-business"],
    "network_policy": {"default": "deny", "loopback": {"bind": "127.0.0.1", "ports": [4311]}, "remote": [], "model_provider": "approved provider endpoint only; resolve before readiness"},
    "secret_refs": [],
    "data_classification": "public synthetic content only",
    "sandbox_requirement": "workspace-write restricted to assigned run roots; verify Windows enforcement",
    "allowed_operations": ["edit isolated source", "run reviewed checks", "serve loopback preview"],
    "approval_required_for": ["dependency installation", "network expansion", "baseline changes", "merge", "deploy", "repository metadata changes"]
  },
  "isolation": {
    "mode": "worktree", "worktree_parent": "D:/FactoryExamples/worktrees/premium-business", "max_concurrent_runs": 1,
    "resources": [
      {"kind": "http-port", "namespace": "premium-business", "allocation_rule": "exclusively reserve 4311; block on collision"},
      {"kind": "cache-and-temp", "namespace": "premium-business", "allocation_rule": "private run-ID directories inside execution root; do not share writable caches"}
    ]
  },
  "limits": {
    "max_repair_cycles": 2, "max_run_seconds": 1800,
    "cost": {"currency": "USD", "per_task_cap": 5, "project_period_cap": 50, "period": "calendar-month-UTC", "measurement": "unavailable", "enforcement": "advisory", "unavailable_action": "human-review"}
  },
  "reporting": {
    "state_root": "D:/FactoryExamples/state/premium-business", "artifact_root": "D:/FactoryExamples/artifacts/premium-business", "retention_days": 30,
    "required_event_fields": ["project_id", "task_id", "run_id", "sequence", "timestamp", "from", "to", "reason", "owner", "contract_revision", "usage", "evidence_refs"],
    "review_policy": "project-owner approves visuals and unavailable-cost exception before execution",
    "escalation_destination": "current task conversation", "external_notifications_authorized": false
  }
}
```

### Example B: complex 3D/WebGL animated website

Proposed filename: `factory.project.json` in a different fictional project root.

```json
{
  "schema_version": 1,
  "contract_revision": "example-webgl-1",
  "project": {
    "id": "example-webgl-experience", "name": "Example Immersive Experience", "root": "D:/FactoryExamples/webgl-experience",
    "repository": {"vcs": "git", "remote_identity": "urn:example:repository:webgl-experience", "base_ref": "main"}
  },
  "purpose": {
    "type": "3d-webgl-animated-website",
    "objectives": ["Deliver an interactive 3D narrative", "Provide accessible motion and non-WebGL fallbacks"],
    "deliverables": ["Interactive scene", "Scroll animation", "Fallback page", "Rendering and performance evidence"],
    "exclusions": ["Accounts", "Asset licensing acquisition", "Production deployment"]
  },
  "stack": {
    "status": "selected",
    "components": [
      {"name": "Vite", "version_constraint": ">=6 <7", "role": "bundling"},
      {"name": "TypeScript", "version_constraint": ">=5 <6", "role": "application logic"},
      {"name": "Three.js", "version_constraint": ">=0.170 <0.180", "role": "WebGL rendering"},
      {"name": "GSAP", "version_constraint": ">=3 <4", "role": "animation timing"}
    ],
    "prerequisites": ["Compatible pinned Node runtime", "Reviewed lockfile and preinstalled dependencies", "Licensed local assets", "Named GPU reference device"]
  },
  "instructions": {
    "project_files": ["AGENTS.md"], "architecture_files": ["docs/architecture.md", "docs/rendering-qa.md"],
    "factory_policy_ref": "urn:example:factory:AGENTS.md", "factory_policy_revision": "foundation-1"
  },
  "capabilities": [
    {"id": "webgl2-reference-device", "required": true, "status": "unknown", "evidence_ref": null, "verification_date": null},
    {"id": "deterministic-frame-capture", "required": true, "status": "unconfigured", "evidence_ref": null, "verification_date": null},
    {"id": "gpu-performance-sampling", "required": true, "status": "unknown", "evidence_ref": null, "verification_date": null}
  ],
  "expertise": {
    "skills": [
      {"id": "example-accessible-ui-review", "scope": "shared", "revision": "example-1", "catalogue_ref": "urn:example:catalogue:accessible-ui", "required": true},
      {"id": "example-scene-performance", "scope": "project", "revision": "example-1", "catalogue_ref": "urn:example:catalogue:scene-performance", "required": true}
    ],
    "delegation": {"mode": "conditional", "max_concurrent_agents": 3, "selection_criteria": ["Independent shader/rendering diagnosis", "Independent accessibility fallback review", "Only disjoint write scopes; orchestrator integrates"]}
  },
  "tools": [
    {"id": "npm", "kind": "local-command", "executable_or_integration_ref": "npm.cmd", "version": null, "status": "unknown", "permitted_operations": ["reviewed build and rendering QA scripts"]},
    {"id": "gpu-browser", "kind": "browser-test", "executable_or_integration_ref": "project Playwright runner and named GPU device", "version": null, "status": "unconfigured", "permitted_operations": ["localhost navigation", "frame capture", "performance sampling"]}
  ],
  "commands": [
    {"id": "build", "executable": "npm.cmd", "args": ["run", "build"], "cwd": ".", "timeout_seconds": 240, "environment_refs": []},
    {"id": "render-qa", "executable": "npm.cmd", "args": ["run", "qa:render"], "cwd": ".", "timeout_seconds": 600, "environment_refs": ["run-local-http-port", "reference-gpu-profile", "deterministic-scene-seed"]}
  ],
  "quality": {
    "gates": [
      {"id": "build", "required": true, "command_ref": "build", "procedure_ref": null, "pass_criteria": "Exit 0; zero type/build errors", "evidence_required": ["exit status", "build log"]},
      {"id": "render", "required": true, "command_ref": "render-qa", "procedure_ref": null, "pass_criteria": "All matrix scenarios pass; zero WebGL errors; <= 0.5 percent pixels differ by more than 16 of 255 at fixed camera, seed and times 0, 2, 5 seconds", "evidence_required": ["seed and camera state", "renderer/browser versions", "frame comparisons", "console log"]},
      {"id": "performance-and-fallback", "required": true, "command_ref": null, "procedure_ref": "docs/rendering-qa.md#reference-device", "pass_criteria": "On named desktop GPU: p95 frame time <= 20 ms over 60 seconds after 10-second warmup; <= 300 draw calls/frame; zero lost-context crashes; keyboard and reduced-motion flows pass; GPU-disabled fallback works; project-owner and rendering-reviewer sign off", "evidence_required": ["device and driver profile", "frame-time samples", "draw-call samples", "fallback recording", "reviewer signoffs"]}
    ],
    "browser_matrix": [
      {"engine": "chromium", "channel_policy": "project lockfile with hardware GPU", "viewport": {"width": 1920, "height": 1080}, "scenarios": ["fixed-time scene captures", "scroll narrative", "context loss and restore", "60-second performance sample"]},
      {"engine": "webkit", "channel_policy": "project lockfile", "viewport": {"width": 390, "height": 844}, "scenarios": ["touch narrative", "reduced motion", "keyboard navigation"]},
      {"engine": "chromium", "channel_policy": "project lockfile with GPU disabled", "viewport": {"width": 1366, "height": 768}, "scenarios": ["non-WebGL fallback"]}
    ],
    "visual_baseline_ref": "qa/baselines/webgl-v1", "baseline_approver": "project-owner-and-rendering-reviewer"
  },
  "security": {
    "read_roots": ["D:/FactoryExamples/webgl-experience", "D:/FactoryExamples/worktrees/webgl-experience"],
    "write_roots": ["D:/FactoryExamples/worktrees/webgl-experience", "D:/FactoryExamples/state/webgl-experience", "D:/FactoryExamples/artifacts/webgl-experience"],
    "network_policy": {"default": "deny", "loopback": {"bind": "127.0.0.1", "ports": [4312]}, "remote": [], "model_provider": "approved provider endpoint only; resolve before readiness"},
    "secret_refs": [], "data_classification": "public synthetic content and licensed local assets",
    "sandbox_requirement": "workspace-write restricted to assigned run roots; browser GPU process isolated from other project runs",
    "allowed_operations": ["edit isolated source", "run reviewed checks", "read approved assets", "capture local scene frames"],
    "approval_required_for": ["asset downloads", "dependency installation", "GPU/driver changes", "baseline changes", "network expansion", "merge", "deploy", "repository metadata changes"]
  },
  "isolation": {
    "mode": "worktree", "worktree_parent": "D:/FactoryExamples/worktrees/webgl-experience", "max_concurrent_runs": 1,
    "resources": [
      {"kind": "http-port", "namespace": "webgl-experience", "allocation_rule": "exclusively reserve 4312; block on collision"},
      {"kind": "gpu", "namespace": "reference-device", "allocation_rule": "exclusive device reservation for performance sampling; block if unavailable"},
      {"kind": "browser-profile-cache-and-temp", "namespace": "webgl-experience", "allocation_rule": "private run-ID directories in execution root; no personal browser profile"}
    ]
  },
  "limits": {
    "max_repair_cycles": 3, "max_run_seconds": 3600,
    "cost": {"currency": "USD", "per_task_cap": 12, "project_period_cap": 120, "period": "calendar-month-UTC", "measurement": "unavailable", "enforcement": "advisory", "unavailable_action": "human-review"}
  },
  "reporting": {
    "state_root": "D:/FactoryExamples/state/webgl-experience", "artifact_root": "D:/FactoryExamples/artifacts/webgl-experience", "retention_days": 60,
    "required_event_fields": ["project_id", "task_id", "run_id", "sequence", "timestamp", "from", "to", "reason", "owner", "contract_revision", "usage", "evidence_refs"],
    "review_policy": "project-owner approves unavailable-cost exception before execution; rendering-reviewer signs GPU evidence; project-owner approves visuals",
    "escalation_destination": "current task conversation", "external_notifications_authorized": false
  }
}
```

## Schema validation findings

The embedded JSON examples are suitable inputs for a future strict JSON Schema, not claims that a formal schema exists. Local structural checks parse both, require the proposed top-level groups, check scoped IDs and command references, check numeric limits and verify example write-root separation. These checks do not validate files, tools, installations, actual resource locks, licenses or permissions at fictional locations.

Both share coordination policy while differing in stack, skills, resource needs, quality evidence and budgets. Required capabilities remain explicitly unknown/unconfigured, cost review is mandatory and referenced files are fictional: **neither is execution-ready**. Formal schema validation and live readiness validation remain separate future gates. Reject required unknown capabilities, missing references and unapproved budget exceptions before `ready`.

## Persistent task state and recovery

Design only: use project-namespaced task JSON aggregates and separate run artifact directories under approved roots. Keep mutable data outside `factory.project.json` and outside source checkouts. No database or service is required at this stage.

**Identity and records.** Generate immutable random UUID task/run IDs; qualify dependencies with project ID and task ID. Never use a title or CLI session ID as the primary key. A task aggregate contains contract revision/hash, request and acceptance criteria, dependency IDs, lifecycle state, monotonically increasing revision, cumulative repair/time/cost counters, active run ID, owner/lease/fencing token, runs and transition history. Each run records its UUID, parent/retry link, exact executable version, execution root, branch/worktree identity, session ID when available, start/end times, command operation IDs, process identity/start time, status, evidence hashes, usage source and stop reason. Pre-run events may use `run_id: null`.

**Transition validation.** Validate expected revision, current state, authorized actor, contract snapshot, dependency status, limits and evidence before committing a transition. Normal allowed edges:

| From | To | Guard |
| --- | --- | --- |
| queued | ready | Unique IDs; acyclic resolved dependencies succeeded; permissions, resources and checks resolved |
| ready | running | Exclusive task/root/resource claim; durable run intent; limits available |
| running | verifying | Implementation outcome and command status recorded |
| verifying | repairing | Diagnosed in-scope failure; reserve and increment repair counter before repair |
| repairing | running or verifying | Same owned run or explicitly reconciled successor; limits remain |
| verifying | awaiting_review or succeeded | Required automated gates passed; succeeded also requires all applicable approvals |
| awaiting_review | succeeded or repairing | Signed approval, or documented in-scope review rejection with available repair budget |
| blocked | ready | Blocker resolved; full readiness and dependency checks repeated |
| nonterminal | blocked, failed or cancelled | Reason and evidence; active process reconciled/stopped; record unresolved external effects |

`awaiting_review` can also enter `blocked` for missing reviewer/access. Terminal states have no direct edge back to running. An explicit retry decision may reopen failed/cancelled work to queued with a new run on execution, preserved history and remaining task-wide budgets. Succeeded work requires a new task. Dependencies failing or being cancelled block dependents; do not auto-cancel unrelated work. Cross-project dependencies need approved interfaces. Never reclassify an unverified run as succeeded from exit code alone.

**Atomic updates and duplicate prevention.** Proposed first implementation: one writer per task plus exclusive OS file locks for task, canonical execution root and shared resources. Acquire multiple locks in canonical sorted order; prohibit concurrent use of overlapping roots. Read current revision under lock, append the event and run changes inside one aggregate, write a same-volume temporary file, flush, then atomically replace the aggregate. Acknowledge only after durable success; never update an independent event log and snapshot as if they were one transaction. Readers see complete old/new versions. Test Windows replacement, sharing and crash behavior before relying on durability; unsupported storage must block execution.

Persist a unique claim/operation ID and launch intent before starting a process. Duplicate requests with the same operation ID return the recorded result or uncertainty; they never launch again. Use owner UUID, monotonic fencing generation, 5-second heartbeat and 30-second lease as proposed pilot defaults. Lease expiry triggers investigation, not takeover: prove the previous process is stopped and release resources before issuing a new generation. A stale writer must fail its revision/fence check. A future launcher must reconcile crashes between intent and recorded PID; missing PID is not proof no process started. Keep execution serialized until these cases are tested.

**Interrupted recovery.** Preserve the interrupted run; record `blocked` with interruption reason where completion cannot be established. Inspect only authorized process identities (PID plus creation time), root/worktree changes, durable events and artifacts. Reconcile last command's effects, elapsed time and reserved costs. Unknown billable usage remains unknown, not zero. Never replay migrations, publication or other external effects without verifying their outcome. Resume conversation only by explicit recorded session ID when useful; create a new execution run linked to the interrupted one after ownership is safe and readiness revalidated. CLI resume is not recovery authorization.

**Retention.** Evidence is immutable per run: stdout/stderr, exit status, test reports, screenshots, baseline references, machine/browser/GPU versions, reviewer signoff and usage provenance. Record relative artifact paths, content hashes, size and timestamps. Redact secrets before durable capture; never collect credential files. Task aggregate references only completed artifacts; orphan temporary artifacts can be reconciled later. Retain evidence for the contract's 30/60 days after terminal completion, subject to approval and legal/review holds. Retain task summaries and deletion tombstones for a proposed 365 days; adopt a final retention policy before cleanup. Cleanup must verify project ownership and containment and must never delete source or user-managed skills. No cleanup runs now.

## Exact CLI smoke-test plan and safety boundary

### Completed safe checks

Verified this exact JetBrains-managed launcher without PATH changes:

```text
C:\Users\Aashish Risal\AppData\Local\JetBrains\PhpStorm2026.2\acp-agents\codex-acp\2.18.0\node_modules\.bin\codex.cmd
```

`--version` returned `codex-cli 0.180.0`. Launcher SHA-256: `2B3DD1940B0BEDFCB54528A42694A6A85FDAC196EA877115419A25381ED1005F` (wrapper identity only, not the underlying package). `--no-daemon exec --help` exited 0 and showed the expected exec options. This validates help parsing, not daemon-free model execution. No model prompt was submitted.

### Stop condition observed

Installed help explicitly says `--ignore-user-config` still uses `CODEX_HOME` for authentication, while `--ephemeral` promises only that session files are not persisted. Runtime home writes, inherited integrations, provider access and complete no-daemon behavior are not established. Under the user's instruction to stop on uncertain side effects and avoid authentication-file access, the model execution was **not launched**. No bypass, trust grant, home redirection, credential copying or configuration modification was attempted.

### Disposable run after blockers are resolved

Use a unique directory under an approved temporary root, outside client projects and factory instructions. Contents: a minimal `response.schema.json`, no project config, no skills, no agents and no Git repository. Create only during an authorized execution stage. The schema requires an object with `probe` equal to `factory-smoke-v1` and `ok` equal to true, disallowing extra properties. Review exact network/authentication behavior and cost authorization first; if it cannot meet current restrictions, do not run it.

Planned argument vector, passed directly by a process runner rather than assembled shell text:

```text
<exact launcher above>
--no-daemon
exec
--ignore-user-config
--ephemeral
--skip-git-repo-check
--sandbox read-only
--no-subagents
--disable multi_agent
--disable multi_agent_v2
--no-read-memories
--web-search disabled
--color never
--json
--output-schema <absolute disposable root>/response.schema.json
--output-last-message <absolute disposable root>/final.json
-C <absolute disposable root>
Return only an object matching the response schema: probe is factory-smoke-v1 and ok is true. Do not use tools, read files, modify files, delegate, or contact any service other than the model provider.
```

This prompt is a behavioral constraint, not enforcement against hooks, integrations or runtime writes. Do not add `--ignore-rules`, `--trust`, approval bypasses, App Server commands or broad write access. If an approval request occurs, stop and report; do not route it to automatic review. Confirm remaining approval semantics before execution; no unattended acceptance is authorized.

Capture stdout to `events.jsonl`, stderr separately to `stderr.log`, process exit code to a result record and the CLI-produced final message to `final.json`. Close stdin immediately. Preserve argument vector and timestamps, never the full inherited environment. Apply a 60-second execution deadline and zero repair attempts; a timeout is a failed probe, not a reason for automatic retry.

Success requires: exit 0; every nonempty stdout line independently parses as JSON; observed terminal success event according to the installed event contract; final JSON validates against the supplied schema; final-message artifact agrees with the final response event; no tool calls, approvals, unexpected writes or lingering owned processes. Unexpected event types or usage fields are recorded, not guessed. A parse/schema failure is failure even with exit 0; a terminated probe must never be counted as success.

**Termination design:** first validate a Windows process-tree containment harness using a disposable benign local sleeper, with no Codex execution. It must create the process suspended, attach it to an owned Job Object configured to terminate children on close, then resume it; use hidden processes and narrowly scoped handles. Cancel gracefully where supported, wait at most 5 seconds, then close/terminate only that job. Confirm all owned descendants exited; never kill by executable name or target existing IDE/shared processes. If Windows job assignment, graceful signaling or process attribution is unavailable, stop. A parent-only kill is insufficient. This harness is a future test utility, not implemented here.

After harness validation and an authorized normal probe, a separate forced-cancellation probe can verify CLI termination. Cancel once the child is active; if it finishes first, report cancellation untested. Preserve partial output and timeout/termination reason. Do not force a long model task merely to create a cancellation window. Application-created artifacts are restricted to the disposable root; inspect an approved bounded before/after file inventory for unexpected writes. Full home inspection is not permitted, so evidence of home-write isolation must come from a separately approved containment mechanism, not a claim inferred from `--ephemeral`.

## Read-only skills and configuration validation procedure

“Read-only” means inspecting existing approved fixtures and metadata; it does not authorize installing fixtures, changing trust or invoking bundled scripts. Do not use `--ignore-user-config` to test shared configuration and then conclude shared discovery failed. Avoid whole-config dumps, environment values, authentication files and unrelated user data. Do not run `doctor` or broad configuration diagnostics as a shortcut.

| Target | Minimal procedure | What establishes a pass / blocker |
| --- | --- | --- |
| Project `.agents/skills` | In a later approved project that already contains a harmless instruction-only skill, inspect its `SKILL.md` metadata and parent-directory scope. Use the client's documented skill listing, then explicit invocation requesting only its marker. Read only approved project files | Listing plus marker and evidence of selected path/revision; if no existing fixture, mark blocked rather than install one |
| Shared skills | Select an already exposed, approved instruction-only shared skill; inspect metadata only, verify listing from two distinct approved project roots without executing scripts | Same shared path/revision appears; project skill does not leak across roots. Do not scan user directories indiscriminately or infer `.agents/skills` discovery from IDE-injected skill availability |
| Trusted project config | Use a project whose trust already exists, confirmed through a supported UI that does not expose credentials. Review only a harmless approved project setting, such as verbosity, and use a supported effective-setting view if available | Evidence attributes value to project layer. A coincidentally matching model response is insufficient. If no safe trust/effective-setting view or no approved fixture exists, blocked; no `--trust` and no global trust edits |
| Project custom agents | Inspect an existing approved `.codex/agents/*.toml` file and supported agent listing, without spawning it | Listing attributes ID to the project file and excludes it in another project. Discovery is distinct from execution/inheritance. If no safe listing or existing agent exists, blocked; no permanent or temporary agent creation in this stage |

Any model-based portion inherits the smoke-test authentication, write-isolation, budget and termination prerequisites. A failed lookup is scoped to the tested client/version/root; it does not prove a capability is unsupported everywhere. No discovery/configuration model tests were performed here.

## Minimal Air integration test

After the normal smoke test is safe, use its unique `factory-smoke-v1` marker plus run UUID in the prompt and record any returned session ID. Observe the existing Air Agent Sessions view, using its existing project/session filters, for up to 60 seconds. Do not start an Air session, attach a project, change settings or call a presumed API to make it appear. Pass only if the independently launched execution is identifiable by marker/session ID and its completion is visible. Capture a scoped screenshot and matching timestamp without unrelated conversations.

The planned run is ephemeral: Air may legitimately not retain or display it. Absence means only “this ephemeral invocation was not observed,” not “Air cannot observe CLI sessions.” A persistent comparison would require separate authorization because it writes session state; do not remove `--ephemeral` silently. No Air observation test was performed in this stage.

## Blockers and implementation order

1. Review these contracts and finalize the formal JSON Schema and canonical-path/reference readiness rules. Fictional examples must never be registered or executed.
2. Resolve authentication/runtime-write restrictions, provider budget and daemon-free behavior for a disposable CLI probe without global changes. If impossible within the restrictions, report the precise exception needed; do not run.
3. Validate owned process-tree termination with a benign fixture, then run the minimal CLI probe and optional forced-cancellation probe. Test JSONL and structured-output handling against actual events.
4. Observe the independent run in existing Air. Validate skills/configuration/agent discovery only against approved existing fixtures; record blocked tests where fixtures or safe inspection interfaces are missing.
5. Separately authorize implementation of task-record atomicity, locking, crash reconciliation and budget counters, with meaningful fault-injection tests. This plan does not implement them.
6. Select and authorize a real pilot only after readiness and safety prerequisites pass. Keep native interfaces first; no SDK/App Server or custom orchestration extension is justified here.

Completed validation: exact launcher/version, wrapper hash, help parsing and local contract structural checks. Untested: model execution, JSONL generation, structured-output compliance, final-message/exit correlation, process cancellation, runtime-write containment, cost telemetry, skill/config/agent discovery, Air visibility, persistent-state fault handling and all hypothetical project quality gates. Only this document was added; no existing foundation/report files, `.idea`, global configuration, PATH or authentication data were changed. No installations, Git initialization, custom agents, registry, daemon startup, orchestration engine or client application work occurred.
