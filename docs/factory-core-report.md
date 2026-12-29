# Factory Core implementation

Milestone 1 implements local registration, contract validation and task state. It preserves PhpStorm, Air and Codex in their agreed roles. The milestone used fictional project fixtures and did not require a live Codex invocation.

| Files | Role |
| --- | --- |
| `package.json`, `src/cli.ts` | Dependency-free Node setup and JSON command interface |
| `src/schema.ts`, `src/contract.ts` | Exportable JSON Schema version 1, strict structural validation, canonical paths, semantic checks and readiness |
| `src/store.ts` | SQLite registry and task state, guarded transitions, revision checks, evidence history, exclusive claims and stale recovery |
| `src/execution-adapter.ts` | Typed boundary for the later Codex adapter |
| `tests/core.test.ts` | Contract, registry, lifecycle, concurrent process, atomic rollback and restart tests |
| `README.md`, `docs/factory-core-report.md` | Setup, usage and implementation results |

`AGENTS.md` and the roadmap were updated to reflect the authorized implementation scope. The store uses Node's built-in SQLite transactions rather than the proposed JSON file replacement design. This keeps writes and ownership checks atomic locally without a package or service. SQLite emits an experimental warning on the tested Node version.

## Verification

`node --test tests/core.test.ts` on Node.js 24.13.0 for Windows passed 12 tests. Tests cover both planned contract examples, invalid fields and semantic failures, distinct roots and duplicate IDs, junction aliases, dependencies, transitions, evidence rollback, process contention, stale claims, retry fencing, an interrupted write transaction and committed state reload. Test databases and projects were disposable.

## Remaining work

Task owners record evidence and attest that execution has stopped. The core does not inspect a live runner or independently verify claimed gate results. Contract validation does not grant permission. Shared resource reservations, catalogue-backed skill verification, hard budget enforcement, retention cleanup and approved cross-project dependency interfaces remain pending.

The user reported that isolated authentication and a basic Codex 0.180.0 structured response succeeded after the earlier blocked report. JSONL capture and reliable exit-code handling remain unresolved. The next implementation milestone should test the native execution adapter and its timeout, cancellation and containment behavior before a supervised pilot.
