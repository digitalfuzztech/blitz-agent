# Blitz Agent project status report

## Executive summary

**Milestones 1–4 are verified within the approved synthetic Windows scope.** The operational registry and four historical fixture registries passed SQLite integrity checks. The guarded Windows suite passed all 100 tests. The b403 acceptance used its original approved planner and writer, then completed the same execution through reviewed quality-only recovery. The live attempt stopped at a lost writer-to-verification checkpoint. The correction now commits writer evidence with the verifying transition, and the regression reopens SQLite to confirm it survives.

The audit made no Codex CLI invocation, model request, production change or Milestone 5 implementation. Runtime source was left intact during that audit. The [Milestone 4 closeout](milestone-4-closeout.md) remains the historical acceptance record.

The pre-Milestone 5 remediation resolved both lifecycle gaps from the audit. Eligible managed runs can resume deterministic gates from a durable writer checkpoint, and managed jobs with mandatory human review have explicit approval and rejection. The changes were verified with synthetic historical model observations and real supervised quality gates. Additional factory model requests were zero.

## Objective and locked architecture

Blitz Agent exists to turn one substantial requirement into a verified change for the correct registered project. It keeps project instructions, skills, native specialist decisions, implementation, deterministic verification, bounded repair and delivery evidence under one task instead of requiring the operator to coordinate each stage manually. The contract and controller are stack-neutral. The currently approved command and browser harness is deliberately narrow. Premium sites, animated and 3D experiences, full-stack applications, SaaS and database-backed projects remain intended targets.

PhpStorm remains the IDE and JetBrains Air remains the intended session and workspace visibility layer. Codex interprets requirements, plans and writes through the pinned JetBrains-managed Windows CLI. Native subagents provide conditional read-only expertise. TypeScript Factory Core holds launch authority and state in SQLite, uses Git worktrees for revision and workspace separation, enforces scoped native MXC command policy, and delegates process lifetime to Windows Job Objects. Skills are reviewed selectively and deterministic tools own verification. Symfony-style lifecycle, claims and recovery remain the organizing principles. No alternative component was introduced. Air ingestion of factory task IDs or sessions and authenticated end-to-end IDE visibility remain unverified.

## Component inventory

| Path | Responsibility, interface and dependencies |
| --- | --- |
| `src/cli.ts`, `src/execute.ts` | Parse operation and JSON payload, check approved project digest, create or resolve a task, dispatch controlled execution, signal cancellation and emit a consolidated JSON result. Public commands are listed below. |
| `src/contract.ts`, `src/schema.ts` | Strict v1 contract schema, cross-references, local path rules, completeness and content hash. `schema` prints the same schema used by project registration. |
| `src/store.ts` | Registry, task dependencies, revision fencing, ownership, launch intent, phase sequencing, transitions and evidence. `FactoryStore` uses built-in Node SQLite. `BEGIN IMMEDIATE`, transaction rollback, claim indexes and tokens protect updates. Managed phases are serial. |
| `src/controlled-policy.ts`, `src/execution-readiness.ts`, `src/execution-policy.ts` | Synthetic layout, approved roots and files, contracts, bounded execution and response schema preflight. Generic execution remains fail-closed. |
| `src/execution-adapter.ts` | Resolve and hash pinned files, validate canonical dedicated auth home, read artifacts safely, classify pinned JSONL and verify terminal events, typed outcomes and final output. Historical envelope handling remains explicit and controlled. |
| `src/native-supervisor.ts`, `src/controlled-native-job.ps1`, `src/windows-job.cs` | Read persisted launch intent and bind phase identity, path and deadline. Start pinned executable through fixed PowerShell and C# control code. The Job Object is assigned on process creation and observes the parent, heartbeat, timeout, cancellation and descendant drain. Controller capture provenance is separate from worker-written files. |
| `src/windows-job.ps1` | Explicitly disabled generic production launcher. Retained as a tested refusal boundary. |
| `src/development-plan.ts`, `src/delegation-evidence.ts` | Validate structured plan and dependency ordering. Bind supported V1 targeted child completion to the authorized spawn. Ignore model assertions as completion evidence. Historical V2 replay remains distinct. |
| `src/skill-catalogue.ts` | Match catalogue metadata, expertise references, provenance, permissions and required gate. Verify source/worktree bytes before loading scoped instructions into writer input. |
| `src/workspace-effects.ts`, `src/git-index-evidence.ts` | Bounded manifests, permitted edit comparison, canonical files, digests and semantic checks for the supported Git index. Legacy b401 review permits a narrowly identified post-termination index change after corroboration. |
| `src/quality-policy.ts`, `src/quality-evidence.ts` | Bind contract gates to the fixed reviewed verifier. Classify passed, failed, blocked or uncertain results using controller-observed termination, staged input and artifact checks. |
| `src/quality-job.ps1`, `src/quality-worker.ts`, `src/quality-page.ts` | Supervise pinned Node and Edge. Validate JSON, render static HTML, compare expected values and check content, a disclosure interaction, ARIA and overflow through loopback DevTools. Dedicated profile and PNG output. |
| `src/quality-recovery.ts` | Narrow validation and budget calculation for the original b403 verifying checkpoint. No authority to start a writer or repair. |
| `src/managed-checkpoint.ts` | Validate the controller's persisted writer handoff, original planning lineage and same-snapshot gate evidence before generic quality continuation or managed approval. |
| `src/scheduler.ts`, `src/scheduler-lease.ts` | Inspect task eligibility, acquire and fence the SQLite scheduler lease, run bounded serial batches through the managed workflow or quality continuation, and report operational status. |
| `src/native-acceptance-policy.ts`, `src/native-acceptance-job.ps1` | Historical fixed Milestone 2 one-shot acceptance binding. Still used by its runner and historical validation. |
| `tests/*.test.ts`, `tests/support/` | Guarded unit, protocol, SQLite, filesystem, native supervisor and quality tests. Support includes fixed mock workers and deterministic local tool fixtures. |
| `tests/run-*.ts`, `tests/reconcile-milestone4-stop.ts`, `tests/complete-milestone4.ts`, `tests/audit-*.ts` | Explicit acceptance, non-model tool, review and audit entry points. Completion and reconcile tools are historical maintenance, outside the default suite. |

The shared native supervisor and Job Object implementation serve planner, writer and deterministic gates. A separate test supervisor duplicates some capture and timeout handling for fault injection. The fixed Milestone 2 path and b403 recovery contain specimen-specific IDs and checks. They are referenced and remain useful for historical validation, so the audit retained them. No module was found safe to delete on the strength of a missing acceptance reference. The generic refusal stubs and disabled test categories are deliberate boundaries.

## End-to-end workflow

1. The operator registers a canonical source and approved worktree layout. The controller reads the project contract and validates bound tools, paths, dependency references, budget and expected outputs. Multiple records can coexist.
2. An approved workflow accepts a unique task ID and contract digest. Readiness requires same-project prerequisites to have succeeded. SQLite takes a managed claim, reserves the dedicated auth home and records revision, workspace, schema and launch intent. The claim and auth-home uniqueness indexes cover this registry. Managed launch also refuses if any task in the registry already holds a claim.
3. The supervised controller runs explicit read and write MXC diagnostics. The planner operates read-only, validates a structured plan and may spawn one specialist. New managed plans require targeted completed status for the exact child. Planned dependencies are checked and ordered as handoff data. The writer turn consumes the order as a plan rather than a durable per-item scheduler.
4. The single writer runs with delegation disabled against approved existing files. The controller loads reviewed skill text as writer input and records its hash. It verifies final JSON, event match, receipt, authorized diff, protected snapshot and execution/contract identities before storing the complete handoff with the verifying transition.
5. Managed quality takes that exact snapshot. The controller checks the staged input before and after the gate, accepts controller-observed outcomes and records required evidence. Eligible deterministic failures can consume the one bounded repair using the same task and cumulative budget. Ambiguous effects or termination retain ownership. Successful required gates can transition directly to succeeded in contracts that do not require human review.
6. Terminal state, claim release, run evidence and token usage are durable. The CLI returns one combined report. No merge, deployment or external notification is part of this path.

## Milestone achievement and evidence

| Milestone | Verified scope |
| --- | --- |
| 1 | Local registry, independent canonical project records, contract validation, dependency blocking, guarded transitions, claim fencing, persistence and rollback. Guarded tests and actual SQLite history. |
| 2 | Pinned native CLI, explicit MXC diagnostics and controlled write. Disposable `2a17c955` succeeded with one authorized change, gate evidence and released claim. `2a17c954` remains an unresolved historical fixture. |
| 3 | a833 verified read-only planning, conditional native specialization, separate single writer, deterministic gate and released claim. Its historical V2 timing evidence was accepted under the then-current contract. New managed plans require child-bound V1 status. The independent a833 read-only audit passed. |
| 4 | b403 verified child-bound specialist evidence, reviewed skill writer input, a file-scoped writer, exact snapshot handoff, supervised build/tests and real browser interaction. Recovered quality-only continuation persisted success and released ownership. |

### b403 acceptance

| Item | Independently rechecked |
| --- | --- |
| Identities | Task `quality-b403-approved-acceptance`, execution `5dbdaac7-51d0-4d17-8412-b6e42655debe`, planner `00e834ca-c2b9-4ca6-98ed-8d015e893214`, writer `1923b056-7d3e-4e7b-ba50-8bcd653d489e`. |
| Planning and writing | Two successful MXC diagnostics. Planner verified one spawn, one child-bound completion and zero pending. Writer completed with no delegation and matched structured output. Planner and writer receipts confirmed clean exit and zero active processes. |
| Skill and scope | `disclosure-label` instruction digest matched the recorded writer input. Candidate excluded. Only `faq.json` modified. No scope violations, and source, sibling, scratch and controller-protected evidence matched under the current audit rules. |
| Checkpoint | Original verification file matched the persisted writer snapshot and recovery hash. Recovery charged 75,068 ms of original active time and resumed quality on the same execution. One stored run, zero model retries, zero live repairs. Lifecycle includes a second verifying checkpoint before success. |
| Gates | Build PASS in 712 ms, test PASS in 659 ms and browser PASS in 1,549 ms. Each gate input digest matched the worktree, each gate record matched SQLite, and each receipt drained. The generated `faq.html` matched a fresh deterministic render byte-for-byte. |
| Browser | Edge `159.0.4402.78`. Both viewport dimension headers and SHA-256 digests verified. Expected content, click, ARIA and overflow checks passed at 1280×800 and 390×844. Zero console errors. |
| Usage | Planning 48,554 ms, 48,748 input tokens including 35,521 cached, and 1,726 output. Writer 22,013 ms, 41,882 input tokens including 31,220 cached, and 213 output. Persisted active charge 78,191 ms. Monetary cost unavailable. |
| State | `succeeded`, issued claim released, and no active claim in the main registry. |

The read-only audit compared the build, screenshot, gate-input and receipt bytes with persisted hashes and results. It checked sanitized logs and recorded controller decisions rather than claiming a replay of removed raw model output. [Build](../.factory-tmp/native-test-quality-b403/controller/artifacts/5dbdaac7-51d0-4d17-8412-b6e42655debe/d4dfc1b0-6011-47f0-97f4-2c7a9054b116/faq.html) · [Desktop](../.factory-tmp/native-test-quality-b403/controller/artifacts/5dbdaac7-51d0-4d17-8412-b6e42655debe/88e6f712-b20e-41fd-a356-243f081cf264/viewport-1.png) · [Mobile](../.factory-tmp/native-test-quality-b403/controller/artifacts/5dbdaac7-51d0-4d17-8412-b6e42655debe/88e6f712-b20e-41fd-a356-243f081cf264/viewport-2.png)

### SQLite and historical evidence

| Registry or history | Read-only result |
| --- | --- |
| Operational `.factory-state/factory.sqlite` | Integrity `ok`. Six current synthetic project registrations, ten tasks and fourteen runs. No active or stale claims. Both partial unique claim indexes present. |
| a831 and a832 | Failed with reviewed effects and released claims. |
| b401 and b402 | Failed with reviewed effects and released claims. No historical result was rewritten by this audit. |
| b401, b402 and b403 non-model repairs | Each corrected fixture ended succeeded after one repair on the original task. The separate b401 exhaustion fixture ended failed with one repair used. |
| Historical read-only smoke `milestone2-ibIBZ6/database` | Integrity `ok`. One succeeded probe, no claim. |
| `2a17c954/controller/db` | Integrity `ok`. Stale claim on the historical failed verification still held in its own fixture registry. It does not hold the operational registry. |
| `2a17c955/controller/db` | Integrity `ok`. One succeeded native write, no claim. |
| `2a17c954/controller/registration-check` | Integrity `ok`. One synthetic registration and no tasks. |

Checked 164 retained evidence files. The aggregate SHA-256 fingerprint is `1eb0fa5413dafb9e327da4dd7c5a0741e711d07aa62b69315a8757518b1f721c`. The operational database hash is `8df362593e4d8613d4a0befa8b23a46ce539d3240d06cf69a8a55e38b900dff6`. All five database byte hashes matched across the read-only audit. Existing evidence stores include full structured outputs and sanitized summaries. Audit output excludes credential paths, ownership tokens, prompts and raw model text.

### Test coverage and gaps

The guarded Windows suite passed all 100 baseline tests, and all 106 tests after remediation, with zero failures, skips or cancellations. Its preload allows the installed Node and Git bindings and reviewed PowerShell entry files for mock supervision, production refusal and supervised non-model gates. The controlled-native Codex script remains outside the test allowlist.

- **100 current regressions.** Core uses real temporary SQLite, read-only Git and test process contention. Execution uses fixture payloads, read-only manifests and authenticated-versus-mock receipt checks. Windows tests use real Job Objects with fixture children for lease loss, cancellation, startup interruption, process-tree drain and overflow.
- **Protocol and quality coverage.** Synthetic transcripts cover exact-child V1 completion, event ordering, identity-free V2 rejection, unknown tools and authenticated Code Mode metadata. Verification tests cover artifact handling, workspace scope, gate-input binding, approval and skill integrity. These assertions are distinct from historical real Codex output and Edge acceptance.
- **Persistence and review coverage.** Six added cases exercise reopened SQLite and real CLI operations in separate disposable Git fixtures. They cover concurrent continuation, a retained passing gate, repaired-writer planning lineage, actual supervised build/test/Edge gates, concurrent and stale reviews, restart approval, blocked rejection and refusal for untrusted or changed evidence. Model checkpoints are seeded synthetic observations. Artifact-only and interrupted quality phases remain explicitly ineligible.
- **Real retained evidence.** a833 and b403 prove integrated model turns in their accepted scopes. b403 and the non-model repair fixtures prove actual Edge and verifier execution. Live model repair, full browser navigation and host-wide isolation have no corresponding acceptance in this audit.

## Requirement traceability

| Requirement | Implementation and evidence | Status | Remaining work |
| --- | --- | --- | --- |
| Correct project, context and contract | Registration, schema and readiness in `contract.ts`, `schema.ts`, `store.ts`. Core registration tests and the operational roster. | COMPLETE — VERIFIED WITHIN STATED SCOPE | Add onboarding for separately authorized real projects and more adapters. |
| One requirement through a structured plan and writer | `cli.ts`, `development-plan.ts`, `store.ts`. a833 and recovered b403. | COMPLETE — VERIFIED WITHIN STATED SCOPE | Improve restart and review paths before unattended use. |
| Dependency-aware execution | Same-project task prerequisites in `store.ts`. Plan dependencies in `development-plan.ts`. Core and orchestration regressions. | IMPLEMENTED — PARTIALLY VERIFIED | Durable scheduler and explicit work-item execution if demonstrated necessary. |
| Conditional native specialists | `delegation-evidence.ts`, `execution-adapter.ts`. b403 exact-child V1 and disabled-writer evidence. | COMPLETE — VERIFIED WITHIN STATED SCOPE | Maintain pinned compatibility when upgrading and verify new roles and workloads. |
| Reviewed skill selection and loading | `skill-catalogue.ts`, `store.ts`. b403 writer input digest and catalogue tests. | COMPLETE — VERIFIED WITHIN STATED SCOPE | Native picker attestation and reviewed acquisition, installation and lifecycle remain separate. |
| Reviewed external skill acquisition | Catalogue metadata and future strategy. | FOUNDATION ONLY | Add constrained discovery, provenance review, approved installation and revocation workflows. |
| Owned worktree and native supervised execution | `controlled-policy.ts`, `native-supervisor.ts`, native launcher and Job Object source. MXC diagnostics, fixture tests and live evidence. | COMPLETE — VERIFIED WITHIN STATED SCOPE | Establish separate authorization and containment evidence before external or concurrent execution. |
| Deterministic builds, tests and browser/visual checks | `quality-*.ts`, `quality-job.ps1`, b403 artifacts and tests. | COMPLETE — VERIFIED WITHIN STATED SCOPE | Additional reviewed project adapters and browser layouts. Optional/manual baselines remain distinct. |
| Human sign-off when required | `store.ts`, `managed-checkpoint.ts` and `cli.ts` require an exact revision, valid snapshot and passing required gates for approval. | COMPLETE — VERIFIED WITHIN STATED SCOPE | Reviewer identity is recorded by the local operator. |
| Bounded repair and evidence | Deterministic classifier and shared task budget in `store.ts`. b403 non-model repair and b401 exhaustion evidence. | IMPLEMENTED — PARTIALLY VERIFIED | Crash-fenced retry linkage and controlled evidence for a genuine model repair. |
| Durable completion and safe interrupted recovery | SQLite, phase records, receipts, reviewed reconciliation and generic quality-only continuation of a verified writer. | COMPLETE — VERIFIED WITHIN STATED SCOPE | Interrupted or ambiguous gate activity retains its hold for investigation. |
| Consolidated output and budgets | `execute.ts` and `store.ts` emit task results, logs, time, repairs and token usage. b403 report. | COMPLETE — VERIFIED WITHIN STATED SCOPE | Monitoring, retention policy and trustworthy monetary accounting. |
| IDE and Air visibility | PhpStorm development environment. Earlier Air plugin/session capability inspection. | FOUNDATION ONLY | Verify factory-to-Air correlation on an approved local pilot. |
| Independent projects with durable scheduling | Task-bound approvals, dependency-aware ordering, SQLite scheduler lease and global managed single-run guard. Verified across disposable project queues and with one live scheduled task. | COMPLETE — VERIFIED WITHIN STATED SCOPE | Serial execution under operator-approved synthetic Windows contracts. |
| Concurrent production or client execution | Explicit refusal. | NOT IMPLEMENTED | Separate scope approval and stronger isolation evidence. |

## Findings

| Severity | Finding and impact | Reproducible evidence or next action |
| --- | --- | --- |
| Critical | None established in the authorized audit scope. | The result does not extend to untrusted or production execution. |
| High, resolved | **H1. Interrupted quality continuation was b403-specific.** | `resumeManagedQuality` uses the original controller-observed writer checkpoint, fences stale ownership and reuses verified passing gates on the original snapshot. Artifact-only and ambiguous checkpoints retain their hold. |
| High, resolved | **H2. Managed human review had no terminal action.** | `reviewManagedTask` commits the exact revision-bound review and task/run outcome atomically. Approval requires passing required gates, and rejection preserves evidence and blocks further work pending revalidation. |
| Medium | **M1. File artifacts and SQLite commit independently.** A crash can leave an exclusive phase artifact without the matching committed state. The b403 persistence-order defect was corrected, but that correction does not make filesystem and SQLite writes one atomic operation. | `finishFixtureExecution` writes `verification.json` with `wx` before the SQLite commit. `verifyManagedQuality` writes gate evidence before persisting the observation. `runControlled` claims before directory creation. Use deterministic, restart-safe phase identities and exercise crash boundaries without replaying a model phase. |
| Medium | **M2. Project gate coverage has a fixed fixture domain.** The build/test/browser runner works for contract-bound JSON and the reviewed disclosure renderer. That is insufficient for arbitrary app builds or browser navigation. | `quality-policy.ts` restricts executable token, single argument, expected schema and pinned Edge; `quality-worker.ts` implements the observed scope. Expand via separately reviewed, negotiated bindings as real pilots require them. |
| Medium | **M3. Runtime evidence is bounded to projected events and same-user file checks.** Job receipt, native command policy and verified workspace deltas establish the controlled scope. They do not establish complete nested tool visibility or protection against every same-account filesystem race. | `execution-adapter.ts` permits empty paired Code Mode envelopes only under authenticated synthetic mode. `native-supervisor.ts` and `quality-job.ps1` stage and check files while the worker runs in the reviewed boundary. Keep the current restrictions and distinguish this evidence from production isolation. |
| Medium | **M4. In-repository Gitlinks and backups complicate reproducible onboarding.** The parent checkout tracks 20 embedded source/worktree Gitlinks. A parent commit alone does not preserve the nested worktree file changes. | Inspect `git ls-files --stage` for mode 160000 and retain the current worktrees. Treat portable evidence/export rules as a planned operational improvement, with existing records preserved. |
| Low | **L1. Historical and fixture paths add maintenance weight.** The one-shot launcher, b401 Git-index case, b403 recovery and test supervisor have deliberate narrow roles. | Keep them while evidence verification depends on them. Consolidate only after generic recovery is proven. |
| Low | **L2. Documentation drift obscured the current baseline.** The README had a duplicate mixed-encoding heading, and older design and b401 notes sounded current. | Removed the redundant 31-byte tail and updated status labels while retaining historical reports and the exact formal closeout. |

## Safety and cleanup inventory

The audit preserved all database files, registered worktrees, process receipts, browser evidence, one-shot markers, original fixture repositories, rollback backups and pre-existing dirty worktree markers. Authentication homes and IDE data were outside the audit. Reparse points and linked worktrees were not traversed for cleanup. Cleanup was evaluated against the Git index, direct code and document references, retained receipts and SQLite artifact references.

| Original path or group | Class | Reference and retention check | Action or destination |
| --- | --- | --- | --- |
| `src/`, `package.json` | A | CLI, schema, launch, evidence and recovery dependency graph. | Retained. |
| `tests/` and `tests/support/` | B / F | Guarded suite and explicit, retained acceptance/maintenance entry points. | Retained; added an independent read-only audit command. |
| `README.md`, `AGENTS.md`, `docs/` | C / E | Current guidance and historical or formal acceptance documents. | Consolidated language in place. No historical closeout rewritten. |
| `.factory-state/factory.sqlite` and `.factory-tmp/*/controller/**` or equivalent fixture DB/artifact paths | D / E | Claims, 164 checked evidence files, phase and task links, plus distinct retained fixture histories. | Retained in place. |
| `.factory-tmp/codex-smoke-20261229-000724`, `milestone2-ibIBZ6`, `milestone2-native-write-2a17c95*`, `native-policy-*`, `native-test-delivery-*`, `native-test-quality-*` under `.factory-tmp` | D / E / F | Synthetic boundary probes, registered worktrees, linked revisions and recovery helpers. The b401 and 2a17c954 setup scripts are historical provenance even without a current runtime import. | Retained. |
| `.factory-tmp/quality-tool-preflight-C3Eeny` and `.factory-tmp/quality-tool-preflight-qdE2qV` | E | Similar screenshots and fixture inputs, but separate execution receipts. qdE2qV is referenced by the report. | Retained. Same image bytes do not make the executions interchangeable. |
| Seven root `.factory-m*-backup-*` and `.factory-patch-backup-*` directories | F | 40 indexed files include distinct checkpoints and potential rollback material. The latest usable backup must remain available. | Retained. No backup decommission decision made. |
| Browser temporary profiles, caches, logs or apparently redundant helpers within retained fixture evidence | G / H candidates | Similar filenames alone do not establish safe deletion or absence of evidence value. Profiles may include provenance or inspectable runtime state. | Retained where ambiguous. No recursive move, deletion or archive. |
| Trailing duplicate heading in `README.md` | H | Mixed UTF-16 tail decoded as the duplicate heading `# blitz-agent`. The UTF-8 title remains. No distinct text. | Removed 31 bytes in place. |

**Storage and changes.** Zero files deleted or archived. The only identified safe removal was 31 bytes of malformed duplicate documentation. New documentation and audit tooling add text, so the workspace did not shrink overall. Runtime source, the operational database and fixture evidence were not edited.

## Milestone 5 scheduling

The implementation adds approved pending work to the existing task records and uses one renewable SQLite lease per factory registry. The foreground scheduler dispatches eligible tasks in timestamp and task-ID order across registered synthetic projects and retains one active execution. The same managed claim transaction checks the original approval, Git revision and authentication directory identity. Queue status and ordinary task queries omit claim tokens and dedicated authentication-home fields. Status records observed token counts by phase and reports monetary usage as unavailable. The scheduler preserves retained history and does not clean up evidence.

The guarded Windows regression count increased from 106 to 113 with zero failures, skips or cancellations. Seven scheduling cases exercised real SQLite reopen and contention between processes, deterministic ordering, dependency blocking, contract and auth binding, exhausted budgets, another project's dispatch after a recovered completion, approval and rejection, graceful drain, and interrupted-gate ownership retention. The fixtures seed synthetic writer checkpoints and invoke real supervised Node and Edge gates. A fresh test dispatch reached persisted ownership and launch intent, where the test subprocess allowlist refused the native diagnostic. The separate approved run below verifies live scheduler-to-Codex completion.

Before live acceptance, all five registry hashes matched the baseline. After acceptance, all five passed integrity checks, the four historical fixture database hashes matched, and the operational registry recorded the new acceptance. A read-only comparison with the verified pre-run database matched the stored JSON for all six previous project rows and ten previous task rows. With the new task excluded from the artifact inventory, the 164 historical files matched their prior fingerprint `1eb0fa5413dafb9e327da4dd7c5a0741e711d07aa62b69315a8757518b1f721c`. b403 retained its execution ID, successful state, released ownership, recovery record, three passing gates and both screenshot hashes. Earlier failed tasks retained their outcomes. Implementation and guarded testing spent zero model requests. The closeout used one live scheduled workflow with one planning turn and one writing turn.

### Scheduled live acceptance

The approved specimen was `.factory-tmp/native-test-sched-eea292`, project ID `native-test-sched-eea292`, task ID `m5-scheduled-acceptance-eea292`. Its contract digest was `c0bf8b1cc061a7ae59c4496ad0b9a57b5f0a820a89bdc80503ef9881cc541d96` and detached workspace HEAD was `52d7597659c9ba95b22dd15a7f56aa34e5e07203`. The public registry and queue commands persisted the task with a valid contract, no dependencies and a dedicated temporary authentication home. An independent queue query found it was the sole eligible task and that no execution claim was held.

`node src/cli.ts scheduler run 1` dispatched the task once. A separate query observed exactly one active claim during the write permission diagnostic. Both explicit Windows MXC diagnostics passed under the pinned Codex 0.180.0 and Job Object supervision. The run was `11fbc76f-56aa-4e74-8e0d-f0065035c3c0` and the execution was `6d3e148a-2efc-4a03-8d56-e24960b50b9c`.

| Phase | Evidence | Elapsed |
| --- | --- | --- |
| MXC read and scoped write diagnostics | Both passed with a clean supervised exit. | 1,903 ms and 2,057 ms |
| Read-only planning | `962fe063-6af0-4f47-97e9-ece8fa70be4d`, 9 events, matching structured result and terminal event, CLI and supervisor exit 0. | 14,658 ms |
| Scoped writer | `5c1d98cd-b272-4b03-b93d-c9ace87e9083`, 20 events, matching structured result and terminal event, CLI and supervisor exit 0. | 21,292 ms |
| Build and deterministic test | Both required gates passed. Build HTML SHA-256 `8827206aa3ab331469303cc460a567922042385afe36d687683c28f662f979c3`. | 831 ms and 917 ms |

Only `faq.json` changed and it contained the three exact approved values. Its SHA-256 was `e51ece26679858248f7d44753add01075afbdaa0d24430d341e39d03e5895c77`. Source and protected workspace checks passed. The planner and writer left zero processes in their jobs and spawned no delegates. Reopening SQLite confirmed `queued → ready → running → verifying → succeeded` at task revision 94 with the execution claim and scheduler lease released. Active time was **43,951 ms** of the 180-second limit. Repairs and recovery attempts were zero.

Planner usage was 19,950 input tokens, including 9,903 cached, and 301 output tokens. Writer usage was 43,927 input tokens, including 31,849 cached, and 309 output tokens. Both reported zero reasoning tokens. Monetary cost is unavailable. Build and test artifacts and receipts are retained under the specimen's `controller/artifacts/6d3e148a-2efc-4a03-8d56-e24960b50b9c` directory.

## Practical Pilot 01 — EV Discovery Studio

The approved local project `native-test-ev-01` is under `.factory-tmp/native-test-ev-01`. The managed worktree is `worktrees/studio`. Registry and queue approval bind the three authorized source files `index.html`, `catalogue.html`, and `styles.css` to contract SHA-256 `ec8494b748c28e0a894ce39bdd0638c7a85c2936ab4ccdcf4eaf7c592570f177` and Git revision `5b0f065480714ea1ded0710aff2c8f37e109a9f4`. React, Vite and TypeScript did not resolve in the available workspace. The selected stack uses script-free HTML/CSS native controls. JavaScript linting and TypeScript checks do not apply. The approved budget was 295 seconds and one eligible repair. The project used no delegation or skills. The reviewed disclosure skill was specific to a different project and the API candidate was unapproved.

The reusable application-verification contract binds all three staged source files to the writer snapshot. The reviewed Node gate builds a self-contained HTML document. Its structural checks reject executable markup and external resource references. The existing supervised Edge worker drives real pointer and keyboard interactions with a temporary profile and request interception. It checks the approved selectors, layouts and console and records screenshot hashes. A separate non-model fixture exercised this path with real screenshots at 1440×900 and 390×844 and durable SQLite quality evidence. The EV project remained at its starter state. Native MXC remains the scoped command policy, and Job Objects supervise process lifetime.

The sole eligible task `pilot-01-ev-discovery-studio` was dispatched once via `scheduler run 1`. Run `cafc49dc-6b4c-4e9a-8a73-7cdad6d16808`, execution `aadd4d57-de28-4375-8593-b61061e82c22`, and planner phase `90db9471-2ebb-4dd6-8299-6622837f73d8` are retained. Both MXC diagnostics passed. The read-only planner exited cleanly with nine events and a matching structured result in 19.127 seconds. The planner used 22,332 input tokens including 10,695 cached, 545 output tokens and zero reasoning tokens. The controller rejected work-item IDs `EV-1` through `EV-4` under its lowercase-only dependency ID rule. The workflow stopped before a writer, build, test or browser gate started. There was no writer checkpoint, no pilot screenshot or preview, zero repairs, and no additional live attempt.

A read-only audit matched the controller-observed planner receipt, empty process tree, exact plan hash and unchanged worktree and protected manifests. Guarded reconciliation recorded `planning-failed-reviewed`, persisted `failed` at task revision 51 and released ownership. The scheduler lease was already released. Prior Milestone 1–5 records remain unchanged. The historical audit matched all 179 previous evidence files, seven previous project rows and eleven previous task rows, and all five registries passed integrity checks. The planner prompt now states the existing lowercase ID grammar and bounds. The regression verifies rejection of the observed uppercase IDs and acceptance of equivalent lowercase dependencies. The final guarded Windows run passed 116 tests, including all 113 baseline tests, with zero failures, cancellations or skips. The correction was verified offline.

The original attempt remains failed at plan admission. The planner now normalizes only internal work-item IDs and dependency references from ASCII to lowercase. It rejects ambiguous collisions, duplicate references, missing dependencies, self-dependencies, and cycles after normalization. The wire schema constrains the ID syntax and item count. Gate, tool, skill, specialist, risk, and budget validation still apply to the original values. The retained plan replayed offline with its original hash, yielding `ev-1 → ev-2 → ev-3 → ev-4`. Guarded recovery checks the retained raw plan hash before rederiving the normalized handoff and matching the persisted order. All 119 guarded tests passed before the fresh attempt.

### Fresh authorized scheduler attempt

The new project `native-test-ev-02` retained the approved budget, requirements and browser scenario. Task `pilot-01-ev-discovery-studio-normalized` was the sole eligible task and was dispatched once through `scheduler run 1`. Structured planning passed in 16.847 seconds and the writer received the normalized dependency order `page → catalogue → styles → verify`. The initial execution `8a018a4b-8e6b-4acb-8abd-1956a6d9239a` produced verified writer output and edits to the three approved files. The build, structural test, and browser gate reported `static-source`. The browser gate stopped before Edge rendered the application. An offline replay of the staged source isolated the structural failure to the unsupported `<i>` element. Replacing it in a temporary in-memory copy allowed the compiler to proceed. The retained source, contract, and gate were untouched by that diagnostic.

The one eligible repair, execution `70fa1e52-a040-4722-9d72-fcb55cdab697`, reused the planner and timed out at the shared 295-second deadline. The supervisor reported a drained process tree with exit code 125. There was no verified final output or repair-writer checkpoint. SQLite recorded the timeout and retained the execution claim for explicit reconciliation. The scheduler lease was released. No second workflow, successful application build, verified preview, or pilot screenshots were produced.

The planner reported 22,374 input tokens, 10,739 cached, 463 output, and zero reasoning tokens. The initial writer reported 312,802 input tokens, 293,162 cached, 6,037 output, and 57 reasoning tokens. The timed-out repair reported no terminal usage. Read-only comparison matched all 184 pre-existing evidence files, eight project rows, and twelve task rows, including the original failed EV attempt.

## Trusted local development

The guided terminal workflow inspects projects, proposes reviewed command bindings and creates separate managed Git worktrees. SQLite, scheduler ownership, native Codex, Job Objects and the quality and review lifecycle are shared with the existing controlled flow. Simple work uses one writer turn. New guided contracts use a read-only planner for optional reviewed skill selection or authorized conditional native specialists. Markdown-only GitHub imports require review of a local checkout and record a pinned origin, commit and hash.

The local execution policy allows creating, modifying and deleting application files inside approved directories. Independent snapshots compare the workspace and protected paths. Node quality commands run in separate MXC command sessions. The command policy and Job Object supervision have distinct responsibilities. The current adapter is live-verified for bounded dependency-free Node.js and React/Vite projects. Package build and browser results are recorded below.

Windows non-model acceptance exercised the scheduling path with real MXC permission probes, built-in Node tests and a build artifact. A deliberately failing test showed that gate failure prevents acceptance. Live implementation and delivery were subsequently verified for Stockroom and the React/Vite specimen. The timed-out EV repair was reviewed and reconciled as failed.

The final guarded Windows suite passed 128 of 128 tests. Reproduce the non-model acceptance with `node tests/run-local-verification.ts`, `node tests/run-local-verification.ts --negative`, and `node tests/run-local-verification.ts --stockroom`. They use fresh disposable registries and a process guard that permits the reviewed sandbox diagnostics and gates only. The positive run passes three tests, retains the hashed build output, and reaches success through review after reopening SQLite. The negative run returns the real failing test exit status. The Stockroom baseline builds and fails its intentionally unmet `summary` acceptance while the existing `list` test runs.

The dependency-free Stockroom acceptance `stockroom-summary-acceptance` completed in execution `7802e989-0cce-40c3-90cd-1543d51d6afc`. The scheduler released ownership after syntax, all three tests and the build passed. Only `src/stockroom.js` changed. The subsequent operator review persisted success. The historical EV repair remains failed after guarded reconciliation.

### Package project preflight

The guided adapter can propose standard frozen npm provisioning from a reviewed public npm lock. It retains the lock hash and stages the install separately from the source and worktree. The offline harness verified that npm 11.6.2 skipped a deliberately failing lifecycle hook. The approved registry run retained the existing 463-entry lock, SHA-256 `cb1c5a10b72c950a3597f3a9399229b9870e908603073750a8c1b9d777760980`, and supplied the missing Windows SWC package in the disposable directory. The scheduler requires complete passing package preflight evidence bound to its contract and workspace snapshot.

The guarded suite passed 132 tests. A disposable TypeScript package passed its real build and type check, retained hashed output, and reached success through guarded review after SQLite reopened. Disposable React/Vite and Next.js static-export projects each passed their real build, type check, ESLint and protected Node test under Windows MXC. Vite uses its installed build API and loads the reviewed JavaScript configuration directly, avoiding esbuild's ancestor-directory search. The Next.js fixture uses local code with no remote fonts. SSR and TanStack acceptance remain unverified.

The initial in-MXC Edge checks timed out before application JavaScript loaded. Their retained React/Vite and Next.js executions `692a7b1d-efa4-402d-87da-e67d436848f5` and `f5371515-40d6-43ef-98a8-4e2adb926e77` remain blocked. The approved static package gate now reuses the host-side Milestone 4 Edge and Job Object supervisor. A fixed loopback server exposes only the preceding build's manifest-verified bytes. Edge uses a disposable profile and normal renderer security. The browser request filter and loopback proxy restrict other web destinations and reject tunnels and upgrades. The host gate runs only the reviewed verifier and requires explicit contract approval. Project commands remain under MXC. This is a trusted-local browser boundary with browser-level network controls.

Non-model React/Vite execution `d9ec6507-56ed-4c69-ae94-75650e18fbf3` and Next.js execution `bf7be362-f011-4daf-b7d0-7a9594efffd2` passed all five gates. Edge 159 verified the inventory reveal and took PNG screenshots at 1440×900 and 390×844. Both jobs drained with exit code zero and no console errors. The fixture harness reopened SQLite, rechecked evidence and recorded both non-model deliveries as succeeded with ownership released.

The operator-approved live React/Vite task `web-react-vite-live-acceptance` used project `native-local-10fabaf2` and execution `a3ff0a06-bcd7-469e-a1e2-923e0b54347f`. One scheduled writer added `src/InventoryReveal.jsx` and wired it into `src/main.jsx`. Type checking, Vite build, lint, the protected Node test and the host Edge gate passed. Desktop and mobile screenshot hashes match the non-model baseline. SQLite records `succeeded` after operator review, with no claim and zero repairs. The execution took 36.906 seconds and recorded 30,664 input tokens, including 19,952 cached, and 385 output tokens. Stockroom remains succeeded.

### Daily operation within verified scope

The [operator guide](operator-guide.md) covers onboarding, authentication, one-requirement development, skills, the queue, preview, delivery and recovery. The guided development command now chains a missing non-model package preflight before submission under the same scope approval. Status and delivery readers open SQLite read-only. Earlier inspections advanced SQLite header bookkeeping. A comparison with the accepted registry found identical tables, task rows, project rows and scheduler state. The local delivery preview served the accepted React/Vite export over loopback without rebuilding or starting Codex. PhpStorm's connected project service returned the factory module. Manual worktree review is available in PhpStorm. Air visibility for factory-started CLI runs remains unverified.

Practical daily development is ready for trusted applications that fit the approved Node.js and static React/Vite bindings. The new guidance and orchestration changes were checked without further model calls. Conditional native delegation was demonstrated in retained synthetic acceptance. The expanded guided selection path has regression coverage and needs a representative live task to establish new live evidence. Next.js static export is verified through non-model gates. Server-rendered workflows, linked monorepos, TanStack end-to-end acceptance, arbitrary commands and production isolation remain outside the verified scope.

All 135 guarded Windows tests passed. The read-only evidence audit checked 262 retained files and five SQLite registries. The preceding 219-file inventory matched its original fingerprint.

## Operator commands

Run from the factory root with the installed Node 24.13.0 or later. The first four commands are non-model. Commands that create, advance or recover a task require the currently scoped operator authorization and input documented in [README](../README.md).

```powershell
npm test
node src/cli.ts schema
node --import ./tests/support/no-codex.mjs tests/audit-project-status.ts
node --import ./tests/support/no-codex.mjs tests/audit-milestone3.ts
node src/cli.ts project add <authorized-source-root> [project-id]
node src/cli.ts project list
node src/cli.ts project get <project-id>
node src/cli.ts task list [project-id]
node src/cli.ts task get <task-id>
node src/cli.ts task stale
node src/cli.ts queue add <project-id> <approved-input.json>
node src/cli.ts queue status
node src/cli.ts scheduler run [maxTasks]
node src/cli.ts scheduler stop
node src/cli.ts task resume-quality <task-id> <checkpoint.json>
node src/cli.ts task review <task-id> <review.json>
node src/cli.ts workflow verify <project-id> <approved-input.json>
node src/cli.ts workflow run <project-id> <approved-input.json>
```

`workflow verify` exercises native permission diagnostics and supervised tools without model requests. `workflow run` starts the authorized model phases. An ordinary read-only audit should use the two audit scripts. `tests/complete-milestone4.ts` can mutate a matching historical b403 recovery and is not a read-only audit command.

## Directory structure and audit files

```text
ai-agentic-development/
  AGENTS.md, README.md, package.json
  src/                         Factory Core, native supervisor, plan, skills and gates
  tests/                       Guarded tests, explicit fixtures, recovery and audit tools
    support/                   Subprocess guard and Windows test workers
  docs/                        Locked architecture, roadmap, implementation and closeouts
  .factory-state/
    factory.sqlite              Operational registry
  .factory-tmp/
    codex-smoke-*/              Historical smoke evidence
    milestone2-*/               Earlier fixture registries, probes and one-shot runs
    native-policy-*/            MXC diagnostics and disposable worktrees
    native-test-delivery-a83*/  Milestone 3 fixtures and evidence
    native-test-quality-b40*/   Milestone 4 fixtures, artifacts and inputs
    quality-tool-preflight-*/  Independent non-model tool evidence
  .factory-*-backup-*/         Retained rollback material
  .git/ and .idea/              Repository and IDE state left in place
```

Audit changes are `tests/audit-project-status.ts` and this report, plus status and documentation consolidation in `AGENTS.md`, `README.md`, `docs/architecture.md`, `docs/workflow.md`, `docs/multi-project-model.md`, `docs/implementation-roadmap.md` and `docs/execution-engine-report.md`.

**MILESTONE 5 COMPLETE — VERIFIED WITHIN APPROVED SCOPE**
