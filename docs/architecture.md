# Architecture

## Status

This is the locked design. The implemented registry, task store and controlled native Windows runtime have passed Milestones 1–4 within their tested scopes. The component roles below also describe future behavior. See the [project status audit](project-status-report.md) for the boundary between verified implementation and planned capability.

## Component responsibilities

| Component | Responsibility | Boundary |
| --- | --- | --- |
| PhpStorm | Primary IDE for project inspection, editing and review | Does not become the factory scheduler |
| JetBrains Air | Development workspace, sessions and visibility | Programmatic integration and session behavior require verification |
| Codex | Central task reasoning, coding, coordination and integration | Retains accountability for delegated output |
| Native Codex subagents | Conditional specialist investigation or implementation | Bounded tasks; no permanent team or assumed durable workers |
| Codex skills | Reusable shared expertise and project expertise | Relevant skills loaded progressively |
| Codex CLI | Initial interface for authorized automation | Exact invocation, output and session semantics must be verified |
| Codex SDK or App Server | Potential later interface for a demonstrated CLI gap | Neither is required now; do not operate the experimental daemon |
| TypeScript Factory Core and SQLite | Project identity, lifecycle, dependencies, recovery, history and budgets | Local registry with revision fencing and a single managed execution |
| Windows MXC and Job Objects | Scoped command permissions and process-tree supervision | The tested command and process boundaries do not establish whole-process isolation |

## Coordination model

A task belongs to one registered project. Codex resolves that project's instructions and environment, plans the task, optionally delegates bounded work, validates the integrated result and records the outcome. Air provides the intended workspace/session visibility; the implementation must establish how evidence is surfaced there without assuming an integration API.

Symphony-inspired principles mean explicit lifecycle transitions, dependency gates, bounded recovery and persistent state. They do not require adopting Symphony or reproducing its infrastructure.

Project requirements determine verification: a simple website, animated site, 3D/WebGL experience, full-stack application and SaaS platform share the lifecycle but need different environments and acceptance checks. No default application framework or stack is imposed.

## Capability gates

Before implementation, record installed versions, supported interfaces, relevant official documentation and a small reproducible capability check. Native subagent support in interactive sessions must not be assumed identical to support through automated CLI runs.

An SDK/App Server proposal must identify the blocked requirement, evidence of the CLI limitation, alternatives, operational cost and acceptance test. Custom orchestration requires the same evidence after evaluating native options. Neither change happens implicitly during task repair.

The [workflow](workflow.md), [project model](multi-project-model.md) and [skill strategy](skill-management.md) define requirements for these boundaries. The [roadmap](implementation-roadmap.md) controls when they are implemented.
