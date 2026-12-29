# Task workflow

This lifecycle defines the operating contract. The registry and controlled workflow use persistent SQLite records. The [status report](project-status-report.md) distinguishes verified recovery and review paths from planned scheduling behavior.

## Lifecycle

| State | Entry or transition requirement |
| --- | --- |
| queued | Record task ID, project ID, request, scope and acceptance criteria |
| ready | Dependencies succeeded; instructions, access, environment, budgets and checks are resolved |
| running | Claim execution ownership; record run ID and branch/worktree or execution root |
| verifying | Implementation is ready for the agreed checks |
| repairing | A diagnosed, in-scope failure has an available repair attempt and budget |
| blocked | Missing input, failed dependency, unavailable capability, unsafe condition or exhausted limit prevents progress |
| awaiting_review | Evidence is assembled and required human approval remains |
| succeeded | Acceptance checks and any required review passed |
| failed | Work ended unsuccessfully with a recorded reason |
| cancelled | Work was explicitly stopped; preserve history and user changes |

Normal flow is queued → ready → running → verifying → succeeded, with awaiting_review when required. Verification failure can enter repairing, then return to running or verifying. Blocked work resumes only after the blocker is resolved and readiness is checked again. Failed or cancelled work needs an explicit retry decision and a new run linked to the prior history.

## Execution sequence

1. Resolve the registered project, read scoped instructions, inspect existing changes and establish measurable acceptance criteria. Check dependency cycles and missing dependencies before readiness.
2. Record a plan, permitted operations, environment, checks and explicit numeric repair/time/cost limits. If reliable cost telemetry is unavailable, record that limitation and use enforceable execution/time bounds; do not claim a monetary cap is enforced.
3. Prepare isolation and claim ownership. Prevent concurrent writers to the same execution root. Select relevant skills and delegate only when justified by the task.
4. Implement and integrate changes. Record material decisions, commands and outputs without secrets.
5. Verify using the actual project's commands. Include browser interaction and visual evidence for UI acceptance. Animated or 3D work may need timing, reduced-motion, rendering and performance checks; full-stack work may need integration and migration checks. Define relevant devices, browsers and thresholds per project.
6. Diagnose failures before repair. Count each repair cycle against the task-wide limit across sessions. Retry only within scope and remaining budgets; otherwise block or fail with evidence and a concrete escalation request.
7. Present changed files, check results, artifacts, outstanding risks and review needs. Completion does not imply permission to merge, deploy or publish.

## Persistence and recovery

Persist each state transition with timestamp, reason, project/task/run IDs and execution owner. Retain dependency references, instruction/skill versions, execution location, check evidence, repair count, elapsed time, available usage/cost data and next action. Keep secrets out of records.

After interruption, inspect repository/worktree state and the last durable event before resuming. A stale running state is not proof that a worker is alive or that a command completed. Reconcile ownership and outcomes; do not blindly repeat migrations, deployments or other externally visible operations. Record uncertain outcomes and escalate when they cannot be verified safely.

The managed writer commits its verified checkpoint with the transition to `verifying`. On Windows, an operator can run `task resume-quality` against a claim stale for at least 30 seconds. The controller checks the original contract, execution identities, trusted writer and planning observations, workspace and protected manifests, and remaining budgets. It atomically charges the prior recorded active time and replaces the ownership token. An already recorded prefix of passing gates is reused only when their supervisor observations, input snapshot and artifacts still match. The command runs the remaining gates through the existing verifier and leaves the repair count unchanged.

Supported checkpoints are a completed writer before any gate starts and a completed, durable passing gate prefix. Missing checkpoints, changed evidence, uncertain effects, interrupted gates, nonpassing gate prefixes and exhausted budgets require investigation. An artifact left on disk before its observation commits cannot establish completion. Historical b403 keeps its original specimen-specific recovery evidence.

A managed run requiring human review enters `awaiting_review` after passing verification and releases its process claim. `task review` binds the decision to the current project, task, run, execution and revision. Approval verifies the original snapshot and required gates again. The reviewer name and reason commit with either `succeeded` or `blocked`. Rejection preserves evidence and requires explicit revalidation. No model launch or repair reservation is part of either action. See [operator commands](../README.md#execution-status-and-recovery).

## Bounded scheduling

Queue submission records approval, contract and workspace revision alongside the existing task. Across projects, the scheduler selects only eligible tasks in creation order with task ID as the tiebreaker. All dependencies must be in `succeeded`, including reviewed prerequisites. An enqueued task can be dispatched only through the scheduler. The original managed claim transaction rechecks contract, worktree and auth home identity, policy, resources, task revision and budgets.

One SQLite lease coordinates scheduler controllers in this registry. It renews every two seconds during a foreground batch and expires after 15 seconds. Lease expiry allows another controller to inspect the registry. Active execution claims have their own heartbeat and supervision and remain authoritative for admission. A stale eligible scheduled checkpoint can rotate its execution token and resume only deterministic quality. A stale claim with an interrupted gate or uncertain effects keeps its hold. Operator review and reconciliation follow the existing guarded commands.

The scheduler finishes when the configured batch ends, work is ineligible or outstanding ownership prevents progress. An operator stop request drains the current task and blocks further starts. Ctrl+C requests supervised cancellation. A restarted scheduler leaves previous failed, cancelled and succeeded runs in their recorded states. Eligible repairs belong to the original managed workflow and task budget. The queue reports review dependencies, resource and budget blocks and the current evidence references.
