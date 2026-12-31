# Blitz Agent graphical workspace

## Start the local workspace

From the factory checkout in PhpStorm's Windows PowerShell terminal, use the pinned JetBrains Node 24.13.0 runtime described in the [operator guide](operator-guide.md). Install the locked web dependencies once, build, then launch.

```powershell
npm --prefix web ci --ignore-scripts --no-audit --no-fund
npm run web:build
npm run web
```

The install uses only this product's `web/package-lock.json`. If the exact tarballs are already cached, add `--offline --cache <approved-cache-path>`. Start the built service for operator use. Open the one-time link printed in the terminal within five minutes. A tab can reload using its local session. Restarting the process requires a new link. Conversations and task history persist. Ctrl+C drains the local controller using existing cancellation and supervision.

Project inspection and review work without a Codex login. For task execution, prepare a dedicated Codex home and check its login status using the pinned CLI as described in the [operator guide](operator-guide.md#set-up-the-terminal). Set `BLITZ_AUTH_HOME` in the launcher terminal **before** starting the service. The UI reports whether the dedicated-home binding is valid. Provider sign-in, expiry and account switching are handled outside the web app.

## Everyday workflow

1. Select a registered project, or use **Add project**. **Browse** invokes a fixed Windows folder chooser. An existing empty directory can receive the Node or React/Vite/TypeScript starter. You can also enter the approved absolute path in the form. Review the detected files, checks, write directories, provisioning, browser permissions, time and repairs before registering.
2. Open or create a project conversation. Describe the change in the multiline composer. **Review request** freezes the requirement, workspace, contract, Git revision and approved budgets. **Approve & queue** records a durable task. **Approve & run** sends it through the existing single-slot scheduler. **Verify project** creates a separate approved non-model task. Package projects still require same-snapshot non-model preflight before development.
3. Open **Task inspector** for authoritative state, active phase, timing, limits, repair attempts, recorded usage, specialist evidence when present and controller lifecycle activity. A queued task can be run explicitly. Cancellation is available from the local web process that owns the current run. A run started from the CLI uses that process's cancellation path.
4. Review the verified file contents and gate results. Open recorded screenshots or prepare a two-minute preview for a passing retained static export. Confirm approval or rejection using a reason. Quality-only continuation and reviewed stale effects use the existing Factory Core checks. Uncertain evidence keeps the claim held.
5. **Account & provider** reports the local operator session and execution binding separately. **Lock local workspace** invalidates this web session. It does not log out Codex, change the execution home or stop an existing task.

A supported reference can be stored as an immutable attachment associated with the project conversation. PNG, JPEG, PDF, Markdown and plain text receive bounded format checks. The bytes remain local and unavailable for model processing in this milestone. An explicit text-only decision is required when attached files would otherwise be expected in the request. Native Figma files and unsupported formats are rejected at ingress.

## Implementation boundaries

- `web/` contains the React and TypeScript interface and locked Vite build. `src/web-server.ts` serves the built files and typed operator actions. It uses `FactoryStore`, the existing onboarding functions, the same package preflight helper, `runScheduler` and the guarded review and recovery methods. The graphical queue binds the approval to the reviewed worktree content digest and isolated home identity before admission. A queued first run rechecks the content digest before claiming execution.
- `src/web-state.ts` adds three product tables to the existing SQLite registry for conversation records, submitted requests and attachments. First use creates and verifies a uniquely named pre-web database backup in `.factory-state/`. It does not rewrite project, task or evidence history. Product requests can be interrupted between the conversation record and the task transaction. Existing persisted tasks remain authoritative. An interrupted request is never automatically replayed.
- The HTTP server binds explicitly to IPv4 loopback and rejects unexpected Host, Origin and cross-site requests. A one-time fragment secret exchanges for an in-memory server session and per-action CSRF token. The browser keeps the local operator session in tab-scoped, origin-bound session storage. The session is sent in an authorization header. This keeps it separate from the different loopback port used to serve generated previews. Unlike a host cookie, it is unavailable to the preview origin. CSP, strict asset routing and React escaping limit renderer exposure. This boundary assumes the Windows account and its local filesystem are trusted.
- SSE uses an authenticated same-origin fetch stream. The server publishes current committed task projections, with a process epoch and sequence. The first event on reconnect is an authoritative snapshot. Earlier transient snapshots are not replayed. Durable task events and gate outcomes remain queryable after reload. The browser performs no dispatch when reconnecting. No raw provider output, opaque claim token, authentication-home path or provider credentials are sent as session data.
- `src/web-provider.ts` is the host-side boundary for the verified CLI binding. It does not start App Server, check account balances, initiate sign-in, collect passwords or refresh credentials. The managed CLI currently retains structured evidence and available run-level token observations. Live assistant deltas, exact per-agent attribution, account credits and reset windows remain unavailable in the UI. Child activity appears only when persisted by the managed planner.
- App Server runtime, rich provider chat streaming, model attachment processing, Figma MCP, account management and optional Air integration require separate validation and approval. The existing CLI remains the operational fallback. Concurrent managed execution and public binding remain outside the supported scope.

## Verify without model requests

```powershell
npm run web:build
npm test
npm run test:web
npm run test:web:browser
```

The guarded graphical API tests use disposable factory copies and verify approval fencing, project separation, SSE snapshots, conversation restart, unsupported attachment handling and a real supervised deterministic delivery review. The Edge acceptance uses a dedicated temporary profile and a fixture backend that rejects Codex launches. Screenshots are written to the temporary path printed by the browser test.

Milestone 1 verification passed the TypeScript and Vite build, all 141 existing guarded factory tests, and both new API integration tests. Edge 159 passed at 1440 × 900, 768 × 1024 and 390 × 844 with zero console errors. The browser exercised project switching, conversation creation and reload, registration from an empty directory, and approval into the real SQLite queue. It used the typed path option. The interactive native Browse dialog was not exercised in the automated session. A standalone disposable launcher check confirmed loopback startup and access denial for an unauthenticated project request. The operational database hash stayed unchanged throughout verification.
