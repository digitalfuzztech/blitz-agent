# Task workflow

This lifecycle is a future operating contract. Initial implementation should use the simplest inspectable persistent records that meet it.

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

Persistent writes, ownership/locking, stale-run detection and cancellation handling must be tested before unattended execution. They are requirements, not existing features.
