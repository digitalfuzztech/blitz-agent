# Implementation roadmap

Each stage requires separate authorization. Completing this foundation does not authorize later implementation, installations or configuration changes.

| Stage | Deliverable | Acceptance criteria |
| --- | --- | --- |
| 0 — Foundation (complete) | Operating instructions and five design documents | Architecture is consistent and existing files were preserved |
| 1 — Capability validation and project contract | Versioned capability evidence and a minimal registration/state format proposal | Verify CLI execution, output, session/recovery behavior, native delegation availability, skill discovery and Air visibility against installed versions and official docs; mark unsupported/unknown behavior; validate two distinct project records without executing their code |
| 2a — Factory Core (Milestone 1 complete) | Local project registry, versioned contract validation and persistent task CLI | Test registrations, canonical path conflicts, contract readiness, guarded transitions, concurrent ownership, atomic persistence and restart recovery |
| 2b — Codex Execution Engine (Milestone 2 verified with limitations) | Native Windows CLI adapter, disposable project probe and managed execution recovery | Verified pinned invocation, JSONL, exit codes and structured output in a real probe. Tested process-tree timeout, cancellation and recovery with mock processes. Client pilot, project command gates and stronger runtime containment remain pending |
| 2c — Milestone 2 remediation | Independent supervision, conservative effects recovery and evidence integrity | Test process creation and controller loss on Windows, fail closed at the live entry point, and serialize shared authentication state within one registry. Whole-process filesystem and network isolation remains unsupported |
| 2d — Milestone 2A targeted remediation | Disable unsupported entry points through the lowest runnable layer and separate fixture tests | Production holds claims when evidence is unauthenticated. The approved follow-up uses the pinned local Windows CLI and native permission policy for one disposable run. |
| 2e — Controlled native write acceptance (Milestone 2 complete within disposable scope) | Scoped edit verification and supervised task completion in one synthetic Git worktree | Specimen `2a17c955` succeeded and released its claim. The incomplete `2a17c954` result is retained as historical evidence. |
| 3 — Reusable native execution and orchestration (complete within approved scope) | One approved synthetic project, validated plan, conditional native specialist and one writer | Specimen `a833`: both MXC diagnostics, validated dependency order, one verified read-only native specialist, single writer with delegation disabled, exact deterministic gate, persisted success and released ownership. Historical failed attempts preserved. See [closeout](milestone-3-closeout.md). |
| 4 — Verification and selective expertise (complete within approved synthetic scope) | Project-specific QA plus reviewed skill catalogue and conditional delegation | b403 completed through reviewed quality-only continuation of its original writer, with child-bound V1 specialist verification, reviewed skill input, single-writer implementation, supervised build/test/browser gates and persisted completion. Historical b401/b402 failures were reviewed; see [closeout](milestone-4-closeout.md). |
| 5 — Bounded autonomy and observability (complete within approved synthetic scope) | Foreground scheduler for approved local tasks with recovery and monitoring | All 113 guarded tests passed. The approved `eea292` live task was dispatched once through the durable queue, passed its required gates, persisted success and released ownership. See the [acceptance evidence](project-status-report.md#scheduled-live-acceptance). |
| 6 — Evidence-driven extensions (optional) | SDK/App Server or custom infrastructure only for an observed gap | Document the native limitation, alternatives and operational cost; obtain authorization; prove the extension closes the gap with an acceptance test and rollback plan |

## Readiness and decisions for later implementation

The [project status report](project-status-report.md) records the controlled Milestones 1–5 closeout. Milestone 5 acceptance covers one operator-approved scheduled workflow at a time in the synthetic Windows scope. Interrupted gates without a durable passing observation retain their hold. No further milestone has started.

- Which installed Codex CLI and Air versions/interfaces can support the required automation and visibility? Which capabilities require manual steps?
- What minimal registry and durable task-record format/location will support inspection, safe writes and recovery?
- Which pilot projects are authorized, where are their roots, and what checks and isolation do their stacks require?
- What numeric repair, runtime and cost limits apply, and what telemetry/control mechanisms can actually enforce them?
- What skill sources and installation scopes are approved, and how does the installed Codex discover project skills?
- When should human review be required, and where should blocked-run escalation be surfaced? External messages require explicit authorization.

## Git decision

The original foundation did not initialize Git. The current workspace has a Git repository and retained linked fixture worktrees. Preserve their revision and history bindings and leave `.idea` untouched.

Production and concurrent project execution remain fail-closed. Native MXC acceptance covers model-generated commands under the scoped policy. Concurrent projects remain outside the approved acceptance scope.
