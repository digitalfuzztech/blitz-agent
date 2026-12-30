# Practical Pilot 01 reliability remediation

This is a remediation of the existing controlled Windows architecture, not a new milestone or authorization for production projects.

## Findings from the supplied archive

- The first verified writer completed in 200,754 ms. The original three staged inputs match the pre-repair manifest and original writer verification hash. All three original gates failed at static-source validation.
- A single unsupported, ordinary inline HTML element (`i`) stopped the retained application before browser verification. The repair received only the generic error category. Its writer timed out after 66,817 ms; the controller persisted the drained-job observation but no repair writer checkpoint. Repair count remains one.
- The archive includes staged original application bytes, SQLite and receipts, but omits the source checkout, contract files and actual worktree content. This prevents a local review of the final timed-out workspace and exact browser scenario outside the original Windows environment.

## Changes

- Ordinary safe inline tags are permitted, while executable elements, event-handler attributes, external resources, unsafe links and CSS escapes remain rejected. The same compiler's tag/attribute rules and approved interaction scenario are given to the writer.
- Structural errors forward only fixed, controller-owned diagnostic strings to the repair input. Arbitrary worker content is not promoted into repair instructions.
- Static writer deadline reserves the configured quality gate time plus overhead. A new repair is not dispatched if its remaining approval cannot cover gate deadlines, diagnostic allowance and at least 60 seconds of writer time. This is an admission floor, not a promised duration. No budget increases and no model retries are authorized.
- After separate affirmative effects review, a narrowly matched controlled writer timeout may close as **failed**, with the drained supervisor observation, receipt identity, project contract, Git revision, actual scoped effects and protected manifests revalidated. Missing or ambiguous evidence retains ownership. No success or repair is authorized by reconciliation.

## Verification and operation

`tests/replay-ev-pilot.ts` uses the original retained bytes, matches hashes from SQLite, and independently replays the actual original contract on Windows with the existing fixture Job Object supervisor and pinned Edge. It writes a new diagnostic folder only: it does not alter an original artifact, register a task, or release a claim. `--archive-only` compiles the matching retained bytes without an unavailable original contract; it cannot certify application browser acceptance. The replay's gate results are independent, not managed original-run success.

At preparation: 62 portable guarded tests passed in Linux (the selected 58 baseline tests plus four new regressions), the original retained application compiled without byte changes, and archive-side SQLite/artifact evidence remained unchanged. Windows tests, actual Edge scenario, and local effects review still require the original workstation. No tool attempted to launch Codex or make a model request. The Linux browser executable was unavailable; no browser passage is claimed.

The historical task stays failed/held until local explicit reconciliation; even a passing independent replay does not retroactively certify the timed-out managed repair. Do not begin another milestone or dispatch a model from this remediation.
