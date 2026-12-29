# Capability validation and project contract design

Inspection date: 2026-12-28. Scope: documentation, local help/version checks, read-only IDE probes and official documentation. This is the user's Stage 2; it corresponds to Stage 1 in the existing roadmap. The six foundation files include `AGENTS.md` plus five documents; all six were read. No foundation rewrite is necessary.

## Foundation audit

| Area | Result |
| --- | --- |
| Architecture | Consistent: PhpStorm primary IDE, Air workspace/sessions/visibility, Codex orchestrator, CLI first; SDK/App Server and custom infrastructure require evidence of a native gap |
| Project isolation | Explicit registration and canonical roots; project/task/run namespaces; separate environments, ports, databases, artifacts and budgets; concurrent writers prohibited; worktrees explicitly are not security sandboxes |
| Skills | Shared user skills, project skills and a factory metadata catalogue are distinct; evaluation, installation safety, activation, maintenance and progressive loading are covered |
| Delegation | Conditional, bounded specialist work; no permanent team; orchestrator integrates and verifies results |
| Quality and repair | Project-specific build/test/browser/visual gates, task-wide numeric repair/time/cost limits, durable evidence, blocked/failed outcomes and escalation are defined |
| Recovery | Dependencies, ownership, stale runs and uncertain external effects are addressed as future requirements |

Gaps to resolve, not architectural contradictions:

- Quality gates lack project-specific commands, thresholds, browser matrices and baseline ownership until a project is selected.
- Repair/time/cost values, budget measurement, escalation destinations and approval policy are deliberately unresolved. Instructions alone cannot mechanically enforce them.
- Persistent state format, atomic writes, ownership/locking, dependency validation and retention remain design work. The lifecycle needs an explicit transition validator before automation.
- The roadmap's capability stage includes execution/recovery tests and validation of two project records. This inspection does not complete those acceptance criteria: no model run or actual project records were created. The compatibility walkthrough below is design evidence only.
- Stage numbering differs from this request. Use stage names when approving later work; no renumbering is proposed here.

The current-stage restrictions in `AGENTS.md` remain compatible with this inspection/design task. Later implementation authorization should explicitly update that stage description. No correction to the foundation is needed now.

## Evidence and status definitions

**V** = verified and available locally at the stated evidence level. **C** = documented/available but not configured for this factory. **E** = experimental, deprecated or unsupported surface. **I** = requires additional installation to use the named option here. **U** = unknown until a later bounded test. A help entry verifies an interface exists, not successful execution. Status can differ between this IDE session and a standalone CLI invocation.

Local evidence: `codex --version`, `codex --help`, `codex exec --help`, `codex exec resume --help`, `codex features list` (relevant flags only), `codex mcp --help`, `Get-Command`, `git --version`, `git worktree -h`, Node/npm versions, selected path-existence checks, Node module resolution, product metadata and read-only PhpStorm MCP calls. Official OpenAI docs and the refreshed documentation manual were consulted. No authentication files, token values, environment dumps or session histories were read. Global configuration contents were not inspected, so existing global configuration is not asserted absent.

### Installed capability inventory

| Capability | Status and evidence | Limit or later test |
| --- | --- | --- |
| Active Codex CLI | **V, executable/help:** `0.180.0`, resolved from PhpStorm's `acp-agents/codex-acp/2.18.0/node_modules/.bin/codex.ps1` | IDE-managed installation; do not treat ACP adapter version as CLI version |
| Alternate Codex CLI | **V, version:** user npm `codex.cmd` reports `0.173.0` | PATH-dependent behavior; choose and record an absolute executable/version before automation |
| Non-interactive execution | **V, help:** `codex exec`; prompt argument/stdin, `-C`, sandbox modes, explicit output file, `--json` JSONL, `--output-schema`, image input, `--ephemeral`, `--skip-git-repo-check` | **U:** no model invocation, event parsing, exit behavior, structured-response compliance or Windows sandbox enforcement tested |
| Resume/fork/review | **V, help:** exec resume/fork/review; resume supports explicit session identity | **U:** interrupted-run reconciliation and history durability; resume is conversation continuity, not factory task recovery |
| Native subagents | **V, help:** exec exposes `--subagents` and `--no-subagents`; feature list reports legacy `multi_agent` deprecated/true and `multi_agent_v2` stable/false | **U:** actual spawning, inheritance, limits and cancellation through this CLI; no subagents spawned during inspection |
| Custom agents | **C, documented:** personal `~/.codex/agents/*.toml`, project `.codex/agents/*.toml`; built-in roles documented | Project agent directory absent; no agents created; actual discovery/role behavior still **U** |
| Skills | **V:** this session exposes shared/system/plugin skills and `~/.codex/skills` exists. **C, documented:** repo `.agents/skills`, personal `~/.agents/skills` | Those project/personal authoring directories are absent. Native standalone discovery in this installation remains **U**; existing `.codex/skills` is observed session storage, not grounds to substitute it for documented authoring paths |
| Project configuration | **C, documented:** trusted project `.codex/config.toml`; CLI supports explicit settings and strict config checking | No project config exists here; trust/load precedence and effective settings need a later test; global settings were not read |
| MCP | **V:** CLI has MCP management commands; live PhpStorm MCP calls succeeded | Standalone CLI access to the same IDE server is **U**; callable tools in this session do not prove CLI configuration |
| PhpStorm | **V:** product metadata `2026.2.0.1`, build `262.8665.325`; MCP returned module `ai-agentic-development` / `WEB_MODULE`, VCS roots `[]` | Inspections, run/build/debug tools are exposed but were not executed; a module type does not select an application stack |
| Air in IDEs | **V:** installed `air-plugin` directory and running IDE-managed `air-mux` process; session-title tool exposed | Plugin's exact version and full UI behavior not validated. No standalone Air desktop installation or public orchestration API is established |
| Air sessions/worktrees | **C, documented:** sessions, attached projects, local/new-worktree modes, session/change visibility | **U:** installed-version behavior, CLI-run ingestion and mapping factory task IDs to sessions; this factory has no Git root. `air-ide` did not resolve on this shell PATH |
| Git/worktrees | **V, executable/help:** Git `2.55.0.windows.3`; add/list/lock/move/prune/remove/repair/unlock supported | Repository absent by IDE probe and workspace inspection; creation/recovery not tested. No Git initialization or worktrees created |
| Browser interaction | **V, exposed interface only:** browser/computer-use tools in this session; CLI browser feature flags report enabled | **U:** live browser connection, CLI availability, screenshots, console/network capture and UI QA; flags alone do not establish a usable browser backend |
| Repeatable browser tests | **I for a local Playwright suite:** neither `playwright`, `@playwright/test` nor `puppeteer` resolves from this workspace; no Playwright command on PATH | Chromium and headless-shell cache directories exist under local `ms-playwright`; caches do not establish a runnable framework. Other projects/global installations were not exhaustively searched |
| Runtime prerequisites | **V:** Node `v24.13.0`, npm `11.6.2`; PHP/Python commands resolve | npm emits a `min-release-age` configuration warning; no config changed. Application test tools, interpreters and dependencies must be checked per project |
| SDK/App Server | **E:** installed help labels App Server, remote-control and exec-server experimental; SDK is a documented alternative, not validated locally | No demonstrated CLI gap; no daemon started/repaired and no SDK dependency installed or invoked |
| Usage/cost and execution bounds | **U:** reliable monetary accounting, hard caps and process-tree cancellation not tested | No factory budget enforcement, scheduler, task store or ownership lock exists |

### Authoritative interpretation

`codex exec` is the documented initial scripting interface. It supports structured automation without requiring an SDK. Trust is a separate decision: `--trust` persists trust even with `--ephemeral`; do not use it during an inspection. No exec smoke test was run because it would perform model work and may write session/config-derived state or interact with the shared server. Installed top-level help exposes `--no-daemon`, but its use with exec requires a later controlled check. [Non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode).

Current documentation supports conditional native subagent workflows and project/personal custom-agent TOML files. This is compatible with the architecture; it does not justify a standing team or prove behavior in an automated run. [Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents).

Skills load progressively. Documented project discovery scans `.agents/skills` from the working directory toward the repository root; shared authoring uses `~/.agents/skills`. Duplicate names are not merged. Since CLI 0.176.0 descriptions are omitted from the initial model skill list by default; a future catalogue must not depend on every description being preloaded. [Build skills](https://learn.chatgpt.com/docs/build-skills).

Project configuration loads only for trusted projects. CLI overrides precede project layers, which precede selected profiles and user defaults; managed requirements can constrain settings. Project guidance is not a sandbox boundary, and factory-root `AGENTS.md` is not automatically inherited by projects elsewhere. Resolve and explicitly supply relevant factory policy alongside each project's scoped instructions. [Config basics](https://learn.chatgpt.com/docs/config-file/config-basic).

Air in IDEs documents agent sessions and run modes, including local and temporary Git worktree execution. Temporary session worktrees differ from persistent developer-managed worktrees. Its session view is useful visibility, not verified durable factory state. [Key concepts](https://www.jetbrains.com/help/air/air-in-ides-key-concepts.html), [Start a session](https://www.jetbrains.com/help/air/air-in-ides-start-a-session.html).

Air documents attached-project sessions and external-session visibility, but attached projects do not receive the same IDE capabilities and bundled skills as projects opened in their own window. Test this boundary before multi-project execution. No supported programmatic scheduler API was established. [Manage sessions](https://www.jetbrains.com/help/air/air-in-ides-manage-sessions.html).

Playwright is a suitable future option for repeatable browser checks, screenshots and traces when a project needs it. Its runner and browser dependencies require intentional setup; existing browser caches are insufficient evidence. No tool installation is recommended as part of this stage. [Playwright installation](https://playwright.dev/docs/intro).

## Proposed project contract

Recommend one versioned **JSON** document per project, tentatively `factory.project.json` at the project root. JSON has no required parser package and supports a future JSON Schema. Keep registry entries minimal references to project ID and contract path; do not duplicate the contract in a registry. Neither file nor registry is created now.

The following is a proposed schema in field/type notation, not an implemented validator. All top-level groups are required; empty arrays mean explicitly none. `null` means unresolved and blocks readiness where required, never permission to guess. Paths are relative to the canonical project root unless designated absolute. Store no executable code or secrets in the contract.

| Group | Proposed fields and types |
| --- | --- |
| Version | `schema_version: integer` (initially 1), `contract_revision: string` |
| Identity | `project: { id: string, name: string, root: absolute-path, repository: { vcs: string, remote_identity: string-or-null, base_ref: string-or-null }-or-null }` |
| Purpose | `purpose: { type: string, objectives: string[], deliverables: string[], exclusions: string[] }`; type is descriptive, not a fixed stack enum |
| Stack | `stack: { status: existing-or-selected-or-undecided, components: [{ name: string, version_constraint: string-or-null, role: string }], prerequisites: string[] }` |
| Instructions | `instructions: { project_files: path[], architecture_files: path[], factory_policy_ref: string, factory_policy_revision: string }` |
| Capabilities | `capabilities: [{ id: string, required: boolean, status: verified-or-unconfigured-or-experimental-or-install-required-or-unknown, evidence_ref: string-or-null, verification_date: date-or-null }]` |
| Skills/delegation | `expertise: { skills: [{ id: string, scope: shared-or-project, revision: string, catalogue_ref: string, required: boolean }], delegation: { mode: conditional-or-disabled, max_concurrent_agents: integer, selection_criteria: string[] } }` |
| Tools | `tools: [{ id: string, kind: string, executable_or_integration_ref: string, version: string-or-null, status: capability-status, permitted_operations: string[] }]` |
| Commands | `commands: [{ id: string, executable: string, args: string[], cwd: path, timeout_seconds: positive-integer, environment_refs: string[] }]`; no shell concatenation implied |
| Quality | `quality: { gates: [{ id: string, required: boolean, command_ref: string-or-null, procedure_ref: string-or-null, pass_criteria: string, evidence_required: string[] }], browser_matrix: object[], visual_baseline_ref: string-or-null, baseline_approver: string-or-null }` |
| Boundaries | `security: { read_roots: absolute-path[], write_roots: absolute-path[], network_policy: object, secret_refs: string[], data_classification: string, sandbox_requirement: string, allowed_operations: string[], approval_required_for: string[] }` |
| Isolation | `isolation: { mode: worktree-or-dedicated-copy-or-manual, worktree_parent: absolute-path-or-null, max_concurrent_runs: positive-integer, resources: [{ kind: string, namespace: string, allocation_rule: string }] }` |
| Limits | `limits: { max_repair_cycles: nonnegative-integer, max_run_seconds: positive-integer, cost: { currency: string, per_task_cap: nonnegative-number-or-null, project_period_cap: nonnegative-number-or-null, period: string-or-null, measurement: measured-or-estimated-or-unavailable, enforcement: hard-or-advisory-or-unavailable, unavailable_action: block-or-human-review } }` |
| Records/reporting | `reporting: { state_root: absolute-path, artifact_root: absolute-path, retention_days: positive-integer, required_event_fields: string[], review_policy: string, escalation_destination: string, external_notifications_authorized: boolean }` |

Before implementing a validator, expand the deliberately structured `network_policy` and browser matrix: specify allowed destinations/access policy, browser/version, viewport/device and required scenarios. Gate criteria must name measurable limits where relevant (for example accessibility severity, performance budget, rendering behavior or test pass counts), not merely “looks good.” Manual gates need a named reviewer and evidence procedure.

### Validation and state separation

- Reject unknown schema versions, duplicate IDs, conflicting skills and invalid command/gate references. Reject missing required capabilities and unresolved stack choices needed by the task. Contract changes require review and a recorded revision.
- Canonicalize paths, account for Windows case and junction/symlink resolution, reject unauthorized overlapping roots, and revalidate task execution roots. An allowed path must not silently resolve into another project. Capability or skill declarations do not grant permission.
- Require numeric repair/runtime limits and a cost policy before readiness. A stated monetary cap with unavailable telemetry is not a hard cap; block or request review according to policy. Track limits across retries and resumed sessions.
- Keep mutable tasks/runs separate from the contract. Each needs project/task/run IDs, contract revision, state, timestamped transition reasons, dependencies, ownership, execution root/branch, command/check evidence, repair count, duration, measured/estimated usage, blocker and next action. Use the existing workflow's state vocabulary.
- Store project records and artifacts under project namespaces in approved locations. Contracts reference secret providers, never values. Reporting destinations do not authorize external messages automatically.

Compatibility walkthrough (hypothetical, no project registered): a static website uses its existing build command plus browser/accessibility/visual gates and no database resources. A full-stack SaaS project adds API/integration checks, isolated database/ports, tenant/security acceptance criteria and explicit migration approval. A 3D/WebGL site adds rendering/GPU capability requirements, animation/reduced-motion scenarios, frame/performance thresholds and visual evidence. Other software can use procedure/command gates and an empty browser matrix with a documented reason. The schema imposes no framework or hosting provider.

## Decisions before implementation

1. Select the canonical CLI executable/version and a version-change policy; do not change PATH or upgrade implicitly.
2. Approve the contract filename/schema details, state/artifact roots, retention and factory-policy delivery to external project roots.
3. Choose an authorized pilot repository and explicit isolation, command, approval and quality policies. Decide whether to version the factory separately; Git is still uninitialized.
4. Set numeric limits, cost measurement expectations, review ownership and escalation destination.
5. Plan bounded tests for exec JSONL/structured output, explicit session resume, cancellation/process cleanup, Windows permissions, native subagents, skills and trusted project configuration. Keep custom agents deferred until a task justifies them.
6. Verify Air's installed behavior and standalone CLI-to-IDE connectivity/visibility. Choose a browser testing method per pilot; authorize any installation separately.

## Recommended next stage

Complete the remaining capability-stage acceptance checks first: review two concrete project contracts and run an explicitly authorized, disposable CLI/IDE smoke test with no client code changes. The test must avoid daemon startup and persistent trust/config changes and verify the chosen invocation before use. Then proceed to the roadmap's **one controlled project run**, under human supervision with isolated changes, durable evidence and bounded repair. No SDK/App Server or custom orchestration is justified by this inspection.

Only this report was added. No registry, runtime, project config, custom agents or test suite was created; no software/skills/plugins were installed. No global configuration, authentication data or `.idea` files were modified. No daemon was started or repaired and no client development began.
