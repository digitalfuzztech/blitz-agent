# Multi-project model

## Registration and discovery

A future project registry should reference independent repositories or directories; projects need not live inside this factory. Registration is explicit. Discovery may propose candidates from approved locations, but must not register or execute arbitrary directories automatically.

The minimal project record should contain:

- Stable unique project ID, display name, canonical root and repository identity where available.
- Locations of applicable instructions, architecture documentation and project skills.
- Stack, prerequisites, setup/build/test commands and browser/visual acceptance requirements.
- Execution policy: approved roots, branch/worktree rules, allowed operations and concurrency limits.
- Environment/secret references, task-state and artifact locations, retention policy, repair/time/cost budgets and escalation destination.

Store secret references only, never credentials. Validate records before use and reject duplicate IDs, ambiguous roots, missing instructions and paths outside authorized locations. Define the registry format and location in the next stage; no registry is created here.

## Independent execution

Every task, run, artifact, history event and usage record is namespaced by project ID. Execution context includes the canonical project root and task-specific execution root; validate both before writes or commands. Project selection must be explicit and visible.

Each project supplies its own architecture and stack. Resolve applicable instructions by actual scope and instruction priority, documenting conflicts before affected execution. Factory policy supplies common coordination rules; project instructions supply concrete implementation and acceptance requirements.

For Git projects, prefer an isolated task branch/worktree when compatible with the project. Inspect dirty state and preserve existing changes. Do not initialize repositories, switch branches, move files or clean worktrees merely to fit the model. Non-Git projects require an explicit safe isolation approach before autonomous writes; Git adoption is a separate decision.

Worktrees isolate working files, not processes, credentials or services. Use project-specific environment configuration, ports, databases, caches and artifact paths. Determine stronger process/container isolation only from demonstrated requirements; no container framework is prescribed now.

## Concurrency and accounting

One project must not consume another project's budgets or mutate its files. Serialize tasks sharing an execution root or mutable environment. Enable cross-project parallelism only after ownership and resource isolation are verified. Cross-project dependencies must reference explicit project/task IDs and approved interfaces, not implicit filesystem access.

Maintain per-project task state, execution history, repair attempts, duration and available token/usage/cost records. Label estimates and unavailable telemetry clearly. Budget enforcement needs a verified measurement/control mechanism; do not infer billing from session count.

Registration, execution and archival should be independent operations. Removing a registry entry must never delete project code or history automatically. Define retention and cleanup authorization before implementing cleanup.
