# Codex Execution Engine implementation

## Milestone 4 evidence

The guarded Windows baseline passed 74/74 before implementation. The final suite passed 81/81 with zero failures, skips, or cancellations. Model execution is excluded from that suite. The verified capability remains bounded to approved synthetic projects, one claim, the existing native Windows process boundary, and the fixed reviewed harness.

The registered FAQ fixture used supervised Node data checks and pinned Edge 159.0.4402.78. First, a valid but incorrect JSON fixture passed data-schema validation and failed both acceptance values and browser content checks. The same SQLite verification task accepted one staged non-model correction, re-ran all gates, reached `succeeded`, and released ownership with one repair used. A separate fixture reached its one-repair limit and returned `LIMIT_EXHAUSTED` before a third launch. The passing browser run captured [desktop](../.factory-tmp/native-test-quality-b401/controller/artifacts/b511755e-c31c-4b32-a391-6dbe22440db5/35808f56-6b9c-4178-bd54-4496e3da0168/viewport-1.png) and [mobile](../.factory-tmp/native-test-quality-b401/controller/artifacts/b511755e-c31c-4b32-a391-6dbe22440db5/35808f56-6b9c-4178-bd54-4496e3da0168/viewport-2.png) PNGs. Screenshot hashes were rechecked after reopening SQLite. Both widths passed content, disclosure click, basic ARIA and overflow checks with zero console errors. All supervised gate process trees drained.

The final build worker also produces independently verifiable static HTML. This was checked with a real Node subprocess in the guarded regression suite. The earlier supervised offline build gate covered schema validation. The final artifact-producing build and revised browser rendering path did not run within a completed managed workflow.

The selected local skill was verified against the approved source and worktree bytes. The policy rejects candidates, revoked skills, modified instructions, irrelevant gates, additional permissions and unreviewed dependencies. The live plan suggested `disclosure-label`, and the candidate `api-pagination` was excluded. The live writer did not start, so its explicit instruction-loading step did not run.

Live execution `15fb2e2a-d81a-4d31-bf35-125f681a757a` passed both MXC diagnostics. The planner ran 36,639 ms and reported 61,530 input tokens (48,050 cached) and 681 output tokens. It exited with code 0 under a supervisor that exited 0 and observed zero active processes. Its 20 valid events included a matching final structured response and one native spawn. The completion activity pair arrived before a receiverless and state-less wait. This cannot bind completion to the identified child under the existing verifier. SQLite remains `running` with ownership held, zero repairs, and no writer phase. Source, worktree, sibling and scratch manifests remained unchanged. The live plan was not replayed and historical acceptance records were not rewritten.

Browser verification uses a fixed reviewed renderer, a dedicated profile and local DevTools. It does not navigate arbitrary project pages or execute model-authored scripts. MXC policy applies to sandboxed commands. The host-side verifier is constrained by its reviewed program and Job Object supervision. Neither establishes whole-process host isolation. Static artifact and DOM assertions do not replace human visual review where the contract requires it.

## Current Windows status

Milestone 2 completed within the fixed disposable scope. Specimen `2a17c955`, execution `84b57e4a-f6dd-4166-8cdd-25e057246ef5`, persisted `succeeded` after 9,814 ms, nine validated JSONL events, zero unauthorized edits and a passing deterministic gate. Its claim was released. Specimen `2a17c954` remains an unresolved historical run.

The controlled Milestone 3 workflow approves the registered contract digest, allocates one SQLite claim, runs scoped MXC diagnostics, requests a read-only structured plan, and authorizes a separate write phase only after a verified handoff. Planning may use one concurrent native specialist. The writer has delegation disabled. Exact file digests provide deterministic gates without executing changed project code on the host. Skill references can be suggested from contract metadata. Automatic installation and activation are outside this mode. The plan records a validated dependency order for a single writer turn. The controller does not independently schedule each internal work item.

The first historical delivery specimen (`a831`) passed read-only and file-scoped-write native MXC diagnostics under Job Objects. The diagnostics verified allowed target access and denied writes to other worktree paths, plus denied access to the protected file, Git metadata, sibling, source and controller canaries. The live planner exited cleanly in 20,103 ms, with 11 valid events, a matching structured final message and an unchanged workspace. The planner reported a failed specialist start. The live event stream provided only raw `collaborationspawn_agent` and `collaborationlist_agents` records, with no typed specialist lifecycle evidence. The current evidence does not expose the spawn failure's underlying cause. The strict verifier withheld planning approval, the writer did not start, and task `delivery-policy-a831` was initially retained as `running` with the claim held and zero repairs. It was later reviewed and reconciled as failed, not retroactively passed. No model retry ran.

Published sandbox semantics say native children inherit their parent’s permissions, and pinned exec source distinguishes typed collaboration events from generic raw tool attempts. The typed path is regression-tested with synthetic events. The initial live delegation requirement was not verified in that historical attempt. The subsequent V2 lifecycle repair enabled verified completion in specimen `a833`. [Native subagent controls](https://learn.chatgpt.com/docs/agent-configuration/subagents) · [Pinned JSONL event processor](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/exec/src/event_processor_with_jsonl_output.rs)

## Milestone 3 closeout — accepted synthetic workflow

The final approved acceptance, `delivery-policy-a833`, persisted `succeeded` on December 29, 2026 (execution `ad6ecbc7-0e60-4447-ab6f-45db21abbe18`), with zero repairs and no held claim. Both native MXC diagnostics passed. The read-only planner recorded 15 events and one completed native specialist (one spawned, one completed, zero pending); its plan orders merchant schedule, priority exception, then verification. The separate writer recorded 21 events, zero delegation, a matching structured result and only the authorized `delivery.mjs` modification. The exact SHA-256 delivery gate passed; SQLite evidence records a boolean passing gate. Total model-phase times were 25.752 seconds for planning and 24.639 seconds for writing; monetary cost was unavailable.

A reporting-only defect caused the historical aggregate `verification.passed` to be the policy object instead of a boolean. Future verdicts now use a boolean and have a regression test; historical artifacts and database records remain unchanged. See [closeout audit](milestone-3-closeout.md) for the local read-only checks. The earlier failed `a831` and `a832` attempts remain failed with reviewed effects. Stage 4 is not authorized by this closeout.

## Historical validation and remediation

## Offline event-protocol compatibility repair

The uploaded historical run remains **incomplete**; its saved transcript has no item subtypes and cannot be reclassified retrospectively. Its database and one-shot marker are preserved. The original parser rejected every generic `tool_call` item, including the paired Code Mode `exec` envelope emitted by the pinned release (see [0.180.0 event processor](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/exec/src/event_processor_with_jsonl_output.rs)). A synthetic nine-event transcript reproduces the original rejection and passes with this repair. This is a supported compatibility defect, not proof that the missing historical subtype was necessarily that envelope.

Write-mode verification now recognizes a paired `exec` envelope only with a completed typed local command or file-change event inside it, recognizes named local raw-tool completions and planning metadata, and retains uncertainty for unknown, external, unmatched or incomplete tool events. All item types and sanitized generic tool names are preserved, never tool arguments, output or model text. Read-only restrictions and final-output, supervisor, workspace-effect and deterministic gate requirements remain. No generic production launch route is enabled.

Offline Node 24.24.0/Linux verification: 10 unit/protocol tests, 12 core tests, and 9 portable execution tests passed. The Windows-specific Job Object suite and pinned CLI cannot be rerun here. No Codex executable or model request was launched. The previously spent specimen is untouched. A separately named one-shot specimen (`2a17c955`) can undergo the Windows acceptance procedure with explicit operator authorization; this does not establish completion of Milestone 2 until its managed state is actually succeeded.

## Controlled native write acceptance

The Windows path uses the existing managed SQLite claim and completion flow, with a write contract restricted to one synthetic Git worktree. The controller records the contract and workspace revisions, scoped manifests and a one-shot intent before launch. Successful writes require an authorized diff and a deterministic byte check in addition to the schema, event and supervisor checks. The production CLI, generic launch helpers and client-project execution are disabled.

The pinned Codex 0.180.0 executable ran under the shared Windows Job Object supervisor with an independent 95-second execution deadline and heartbeat. The non-model preflight confirmed explicit MXC in that job, approved writes and denial of protected, sibling, source, controller and Git metadata access. The scoped profile disables command networking. The isolated ChatGPT home supplies CLI authentication. The acceptance applies to trusted local work and establishes neither whole-process OS isolation nor concurrent project execution.

One live execution, `fcd2ff63-fb60-4a86-9666-61f648d2dbbc`, ran for 12,788 ms with zero repairs. The CLI and supervisor both exited 0, and the supervisor observed zero active processes. The final artifact was `{"status":"ok"}`. Nine valid JSONL events ended in `turn.completed`. Telemetry recorded 19,785 input tokens, including 9,806 cached input tokens, and 119 output tokens. The event stream did not report monetary cost.

The independent review reopened SQLite and compared the initial manifests with the worktree, source, Git metadata, sibling, scratch and controller canary. Only `result.txt` changed, to bytes `34 32 0A` in hex. The independent byte gate passed. The managed verifier classified one or more event items as unexpected. The run's sanitized log omitted item subtypes, so the subtype cannot be identified from retained evidence. SQLite records `running` with ownership held for investigation and zero repairs. The database has no success state or passing managed gate verdict for this run. Subsequent code retains sanitized tool item subtypes for diagnosis and keeps the same allowlist. The one-shot seal remains spent.

End-to-end trusted completion remains unverified. A future attempt requires separate authorization. No second model task ran.

## Historical Milestone 2A result

**REMEDIATION COMPLETE — EXECUTION BOUNDARY PENDING.** Milestone 2A closes the production launch and claim entry points and keeps the Windows supervisor available for fixed-worker tests. The earlier real probe is historical evidence.

## Milestone 2A changes and trust boundary

| Files | Change |
| --- | --- |
| `src/execution-policy.ts`, `src/execute.ts`, `src/execution-adapter.ts`, `src/windows-job.ps1`, `src/execution-readiness.ts`, `src/cli.ts` | Production entry points refuse claims, launch specifications, subprocess creation and Codex version checks. Read-only binary hashing remains separate. |
| `src/store.ts` | Production reconciliation retains the claim even when presented with a syntactically valid receipt and effects assertion. Fixture claims are tagged, scoped to disposable temp registries and carry no production launch specification. |
| `tests/support/windows-job-fixture.ps1`, `tests/support/mock-supervisor.ts`, `tests/support/mock-worker.mjs`, `tests/support/fixture-store.ts`, `tests/support/execution-fixtures.ts` | Test-only Windows Job Object implementation and fixed, hash-checked Node fixture. The helper constructs its own command for the fixed worker. No caller chooses an executable. |
| `tests/support/no-codex.mjs`, `tests/unit.test.ts`, `tests/execution.test.ts`, `tests/windows-supervisor.test.ts`, `tests/disabled-category.mjs`, `package.json` | Explicit test categories, a subprocess allowlist, and regression coverage. |
| `README.md`, `docs/implementation-roadmap.md`, `docs/execution-engine-report.md` | Current status, evidence and execution-boundary acceptance criteria. |

The controller owns state transitions and the SQLite registry owns durable claims, tokens, budgets and execution IDs. The supervisor owns the Job Object and can observe that the processes assigned to it have drained. A worker is an untrusted source of output and can have effects outside a supervised process tree. Files in a worker-writable run directory therefore provide diagnostic evidence only. Matching IDs, a process creation timestamp and an exit code cannot authenticate the source of a receipt. In production, a receipt file cannot complete a task, confirm non-launch, or authorize release. An operator assertion about effects cannot replace missing termination evidence. An uncertain claim remains held for investigation. A future trusted supervisor channel must remain inaccessible to the worker and bind observations to the active controller claim and execution generation.

Fixture state transitions simulate that trusted observation separately from production. The controller can abandon only a preparation it still owns in memory, before it records launch intent. Launch intent consumes that preparation authority. A restart, absent PID, missing or invalid directory, or duplicate completion does not recreate it. Tests verify that an established prelaunch stop refunds a reserved repair and that the next genuine attempt still reserves one.

The wrapper-local Node selection race is removed from the current production execution surface because no batch wrapper or native Codex executable can be invoked by the factory. The fixture uses a fixed absolute Node executable and a fixed script. Production artifacts are read through a checked file handle. The code compares file identity at open, rechecks the named file and directory after read, bounds the read, and validates and hashes the same bytes. Path checks do not prove isolation against all same-account NTFS reparse and rename races. A future backend must use a deterministic guest CLI binding and controlled output transfer, with no fallback to wrapper-local runtime selection.

## Verification and test categories

All **45 tests passed on Windows** across the three safe categories: `npm run test:unit` (3), `npm run test:mock` (26), and `npm run test:supervisor` (16). The previous 36 cases remain represented, with the managed cases now using fixtures and the production path tested independently. `npm test` runs the same three categories. `test:codex-capability`, `test:live-ai` and `test:isolation` are explicit disabled categories. They return without invoking a launcher.

No test-name filtering is used. The test preload denies subprocess targets outside its fixture allowlist and the unit test observes a rejected attempt to invoke the pinned launcher. Production launch functions and the production PowerShell script are separately tested for refusal. The fixture native helper holds and verifies the pinned Node executable and fixed mock worker bytes before process creation. Child-controller sources use only fixture or bookkeeping APIs. No real Codex executable, version query or model request was run. No credentials were read for the assessment or tests. The mock registry uses its own synthetic auth metadata.

## Execution-boundary feasibility

Read-only inventory found Windows 11 Home, x64, build 26300, an active hypervisor, 16 logical processors and about 15.4 GiB of RAM. Free space was about 16.7 GiB on C: and 258.6 GiB on D:. The host has JetBrains Node, Git and Edge. The WSL command exists, but no distro was registered for this user and the queried WSL, Virtual Machine Platform and Hypervisor Platform features reported disabled. No Windows Sandbox or Hyper-V management executable, Docker Desktop, VirtualBox or VMware tools were found in the queried command and standard install locations. An existing off-host worker was not verified. These observations do not establish that a virtual machine can be provisioned or that all software locations were searched.

| Option | Assessment |
| --- | --- |
| Native Codex Windows sandbox and existing Job Object | Lowest overhead and keeps host tools available. Codex documents filesystem and network enforcement for generated commands and their children. Its command proxy excludes model and authentication traffic, browser activity and MCP. The Job Object handles process lifetime. Together they leave the Codex client, credentials and controller state without a verified whole-process separation boundary. The installed version's effective sandbox policy was not queried. [Codex Windows sandbox](https://learn.chatgpt.com/docs/windows/windows-sandbox) · [Command proxy scope](https://learn.chatgpt.com/docs/agent-approvals-security) · [Windows Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects) |
| AppContainer or another restricted Windows identity | Can provide filesystem and credential separation and constrain networking when specifically configured. The pinned CLI, browser, development tools and child launch chain have not been verified in such a profile. Per-project ACLs and provider egress would need to be maintained, and the controller channel would need a separate principal. None was created or tested. [AppContainer isolation](https://learn.microsoft.com/en-us/windows/win32/secauthz/appcontainer-isolation) |
| Local Windows Sandbox, Hyper-V VM, or WSL worker | Windows Sandbox is unsupported on this Home edition. The supported Hyper-V host editions exclude Home. No installed off-the-shelf local VM manager or usable WSL distro was identified. WSL would additionally require proof of host mount, interop, network and credential separation. Turning on optional features is outside this assessment. [Windows Sandbox editions](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/) · [Hyper-V host requirements](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/host-hardware-requirements) · [WSL configuration](https://learn.microsoft.com/en-us/windows/wsl/wsl-config) |
| Dedicated Windows guest on an approved external virtualization host | Strongest practical candidate for separating the whole client from the IDE PC and its credentials and SQLite registry. A guest provides Windows tooling, Node, Git and browser verification subject to provisioning. Network restrictions require an external egress policy rather than guest assertions. VM startup, licensing, storage, image maintenance and controlled transfers add overhead and have not been measured. A separate guest per concurrent project could extend the same boundary later. |

**Recommendation:** provision one dedicated Windows VM on an approved external virtualization host, with one disposable project snapshot and one active run at a time. Keep PhpStorm, Air and the SQLite controller on the existing workstation. Use the CLI and Windows process supervision inside the guest, with an authenticated control channel from a trusted supervisor that the worker cannot impersonate, plus separately validated artifact transfer. Start with no host mounts, shared clipboard, forwarded credentials, LAN access or unrestricted egress. Use a fresh, scoped guest credential and an external default-deny outbound policy that permits only the observed, approved Codex authentication and model traffic. Treat guest worktree outputs as untrusted inputs on return. This does not assume Air can directly display a remote worker session. Host-side review can consume exported evidence while Air integration is independently checked.

Operator approval is required for the VM host and license or spend, the project data permitted to leave the workstation, guest tooling and VM image provisioning, the allowed external destinations, and account sign-in using a dedicated credential. None was approved or performed here. Start with synthetic data. Capture startup and run time, guest memory and storage pressure, and browser evidence before choosing a resource allocation.

Required acceptance tests before reopening production:

1. From the guest and a child process, prove the allowed project tree works and sibling project, host credential and controller database canaries cannot be opened or modified. Repeat with junctions, renames and redirected artifacts.
2. Prove approved login and model routing from a dedicated identity and prove outbound access to unapproved domains, direct IPs, LAN and host services fails. Test Git, browser, DNS and integration traffic explicitly. Keep higher-risk connectors disabled until individually verified.
3. Prove one active lease, hard deadlines and cleanup after controller loss, supervisor kill, worker hang and guest reset. Verify signed-in state and writable directories never cross the approved project/guest boundary.
4. Prove a worker cannot forge, replay or suppress trustworthy termination into an automatic retry. Verify user effects review is distinct from drained-job evidence and that unproven startup retains the reservation and claim.
5. Verify the deterministic guest runtime and complete executable resolution, safe artifact opens and independent output/schema validation. Run the synthetic Git, Node and headless-browser checks, then measure startup and resource overhead. Only after these checks may separately authorized live capability and AI tests run.

Remaining severity: **High** for the unimplemented OS boundary and trusted production supervisor evidence. **Medium** for same-account path races, a future production runtime binding and snapshot coverage limits. Claims with no trusted historical evidence intentionally require investigation. This milestone does not resolve them from worker artifacts.

## Previous remediation context

- Windows assigns the suspended launch process to its Job Object atomically using `PROC_THREAD_ATTRIBUTE_JOB_LIST`. There is no fallback to an uncontained launch. The supervisor independently checks a deadline, a controller process handle and a 15-second heartbeat lease. It writes a versioned receipt tied to the execution ID and process creation time only after the active process count reaches zero. Tests cover invalid job assignment, abrupt controller termination before resume and after a descendant starts, a surviving supervisor, heartbeat expiration and a deadline while the controller event loop is stalled. An outer job can kill the supervisor first. Its inner job still kills the owned processes on handle close, and the factory retains ownership if there is no valid receipt. [Microsoft process attributes](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute)
- Termination and effects are separate decisions. Unexpected tool events, malformed or incomplete event streams, timeout, cancellation and output overflow can retain ownership even with a drained-job receipt. Reconciliation requires a versioned matching receipt and an explicit review of effects. The replacement gets a new claim token and execution ID. Prelaunch stops refund reserved repairs. Tests cover missing, malformed and mismatched receipts, uncertain outcomes and retry prevention.
- The identity check pins the wrapper, JetBrains Node executable, JavaScript entry point, package manifests and Windows native Codex executable by canonical path and SHA-256. The supervisor rechecks approved launch bytes and holds read handles with write and delete sharing denied. A disposable launch-file replacement was rejected before process creation. The full real wrapper chain was not executed after these changes.
- Final JSON is parsed, compared to its final event and hashed from one byte buffer. Evidence includes a working-tree digest alongside Git HEAD when available. Git fixtures verified that edits to tracked files and new nonignored files change the digest at the same HEAD. Snapshots are bounded to 512 files and 32 MiB. They exclude ignored Git files and cannot prove that files stayed unchanged between snapshots.
- A SQLite uniqueness rule reserves the canonical temporary authentication home across projects in one registry, including claims held for investigation. Two concurrent controllers were tested against the same database. The lock does not cover external Codex sessions or separate registries. Execution directories are per-run allocations under the recorded artifact root, an identity check is required before receipt collection, and the prospective CLI temporary directory is per run.

## Isolation decision

Codex documents enforcement for generated commands and their child processes. Windows Job Objects control process lifetime. Neither provides the required whole-process filesystem and egress restrictions for this adapter. AppContainer can scope filesystem, network and credentials, and Windows Sandbox supports mapped folders and network controls. This workspace has no verified integration that both enforces those boundaries and runs the pinned authenticated CLI. [Codex Windows sandbox](https://learn.chatgpt.com/docs/windows/windows-sandbox) · [Windows Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects) · [AppContainer isolation](https://learn.microsoft.com/en-us/windows/win32/secauthz/appcontainer-isolation) · [Windows Sandbox configuration](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-configure-using-wsb-file)

The production command and execution readiness transition fail closed. The cross-project test proves that a request to read and modify a sibling project's sentinel never gets a claim or launches. It does not demonstrate operating-system denial inside a live sandbox. No client execution, live Codex probe or global authentication change occurred in remediation. Multi-project isolated execution and Milestone 3 remain blocked.

## Remediation verification

`npm test` passed 36 tests on Windows with Node.js 24.13.0. All 22 existing tests remain. The original restart test now verifies the corrected prelaunch refund and checks that the next attempted retry still reserves budget.

| Changed files | Purpose |
| --- | --- |
| `src/execution-adapter.ts`, `src/windows-job.ps1` | Verify launcher/version, invoke the pinned batch launcher with fixed arguments, deliver stdin, capture streams, bound process lifetime and evaluate JSONL/final output |
| `src/execution-readiness.ts`, `src/schema.ts` | Optional project execution policy, verified binding, path identities, supported schema subset and Git identity checks |
| `src/execute.ts`, `src/store.ts`, `src/cli.ts` | Managed execution intent, ownership, progress, receipt/evidence checks, reconciliation and commands |
| `tests/execution.test.ts`, `package.json` | Windows mock process and integration tests alongside the original core suite |
| `AGENTS.md`, `README.md`, `docs/implementation-roadmap.md`, `docs/execution-engine-report.md` | Scope, usage, status and evidence |

## Historical controlled real execution

The isolated temporary home reported `Logged in using ChatGPT`. The pinned launcher was `C:\Users\Aashish Risal\AppData\Local\JetBrains\PhpStorm2026.2\acp-agents\codex-acp\2.18.0\node_modules\.bin\codex.cmd`. It reported `codex-cli 0.180.0` and matched wrapper SHA-256 `2B3DD1940B0BEDFCB54528A42694A6A85FDAC196EA877115419A25381ED1005F`.

The test used `.factory-tmp/milestone2-ibIBZ6` inside the workspace, a separate database, a disposable project and artifact directory, and one attempt with a 60-second limit. It used read-only, never-approve, no-daemon, ephemeral execution with no subagents, web search or memory reads. The probe project had no Git repository.

| Evidence | Observed |
| --- | --- |
| Execution ID | `f5841283-c52a-4ab2-979c-23c7c5d0dcd6` |
| Session ID | `01a2bdf9-963d-7bc1-86cc-d980d639557f` |
| Task state | `succeeded` |
| CLI and supervisor exit | Both `0`, no termination signal |
| Measured elapsed | 6,242 ms |
| JSONL | Four valid events, including final message and terminal completion |
| Final response | `{"status":"ok","message":"Controlled CLI smoke test"}` |
| Final SHA-256 | `dd9922e282bbafd93cc2ec42c1bdce5f1d5b3c6311b96ca37942f5fd55680359` |

Output and event metadata are in the disposable run's artifact directory. The project directory contained the same three expected filenames after the run. Logs are intentionally sanitized. Raw stdout and stderr were separately bounded in memory, and persisted artifacts omit raw model traces and diagnostic text. The test made no claim about exhaustive host-level filesystem activity. Authentication stayed in the previously isolated home. The temporary launcher script was removed. The live attempt preceded final artifact and retry guard hardening. The final automated suite exercised those changes without a second model call.

## Historical automated verification

`npm test` runs 22 tests on Windows with Node.js 24.13.0. The original 12 core tests were retained. The engine suite tests native Windows argument escaping, stdin, stream separation, JSONL and final-output failures, nonzero exits despite valid output, and cancellation and timeout with a real child process tree. Store tests cover readiness, junction retargeting, linked artifacts, restart without a receipt, restart with a receipt and explicit effects review, token fencing, retry budget and verified artifact binding.

## Known limits

- This engine runs structured probes. It rejects unresolved prerequisites and other required quality gates, and does not run project build commands. It records Git HEAD when available. Git worktree binding was implemented, but the real probe and automated execution fixtures were non-Git.
- The supervisor uses a Windows Job Object. The mock timeout and cancellation tests confirmed the descendant exited. A forced supervisor exit without a matching receipt leaves the claim held for investigation. Restart tests cover reconciliation logic and receipts, rather than hardware crashes or live provider interruptions.
- Canonical paths and directory identities are rechecked, but checks and opens are separate filesystem operations. The sandbox and tool-event checks do not constitute a whole-process filesystem or network policy. Windows reparse-point races and accesses outside monitored paths are not ruled out.
- Task success requires a matching receipt, valid structured output and a matching final event. The adapter does not independently establish business acceptance, clean Git working-tree state, or reliable monetary usage. The real probe used reviewed unavailable telemetry. Shared-resource scheduling and client pilots remain pending.
