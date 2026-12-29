# Controlled Codex CLI execution test

**Verdict: BLOCKED.** The pinned CLI passed preflight. The model call was stopped before launch because the available authentication path could modify existing credentials, and the installed flags do not establish filesystem containment for the CLI runtime itself.

## Executable and completed commands

```text
C:\Users\Aashish Risal\AppData\Local\JetBrains\PhpStorm2026.2\acp-agents\codex-acp\2.18.0\node_modules\.bin\codex.cmd
```

The launcher returned `codex-cli 0.180.0`. Its SHA-256 was `2B3DD1940B0BEDFCB54528A42694A6A85FDAC196EA877115419A25381ED1005F`, matching the wrapper recorded in the controlled validation plan.

| Arguments to the exact launcher above | Exit code | Elapsed |
| --- | ---: | ---: |
| `--version` | 0 | 178 ms |
| `--no-daemon exec --help` | 0 | 142 ms |
| `--no-daemon --ask-for-approval never exec --help` | 0 | 143 ms |

The last command checks option parsing through the help path. It does not exercise the approval policy, sandbox or daemon behavior on a live model call.

## Prepared invocation

The absolute paths below describe the intended disposable directory and files. This invocation was **not run**. Use the disposable directory as the process working directory as well as the `--cd` target, with standard input closed and standard output and error captured separately. The plan reserves one attempt with a 60-second deadline and termination limited to the owned process tree.

```powershell
& 'C:\Users\Aashish Risal\AppData\Local\JetBrains\PhpStorm2026.2\acp-agents\codex-acp\2.18.0\node_modules\.bin\codex.cmd' `
  --no-daemon --ask-for-approval never exec `
  --ignore-user-config --ephemeral --skip-git-repo-check `
  --sandbox read-only --no-subagents --disable multi_agent --disable multi_agent_v2 `
  --no-read-memories --web-search disabled --color never --json `
  --cd 'D:\Programming\ai-agentic-development\.controlled-exec-smoke' `
  --output-schema 'D:\Programming\ai-agentic-development\.controlled-exec-smoke\response.schema.json' `
  --output-last-message 'D:\Programming\ai-agentic-development\.controlled-exec-smoke\final.json' `
  'Return exactly {"status":"ok","message":"Controlled CLI smoke test"} as a JSON object. Use no tools or shell commands. Do not read or write files.'
```

The schema would require exactly the two string fields `status` and `message` with the literal values in the request. Independent validation would parse each nonempty line in `events.jsonl`, require a successful terminal event and exit code `0`, then parse `final.json`, compare its keys and values with the expected object, and cross-check the final response event. `stderr.log` would hold diagnostics separately.

| Model test item | Result |
| --- | --- |
| Request and response | Request prepared above. No request submitted and no response received. |
| Exit code and elapsed time | Unavailable because the model process did not launch. |
| JSONL and structured output | Untested. No event stream or final response artifact exists. |
| Timeout and process-tree cleanup | Untested. |

## Filesystem assessment and blocker

The before/after SHA-256 inventory around the combined help check covered 13 factory workspace files, with zero differences. The report is the intentional workspace addition. No disposable run directory was needed because the model call stopped at preflight. The inventory did not cover files outside the workspace, so it cannot establish the absence of external writes from the help process. There were no model-run side effects to assess.

Installed help states that `--ignore-user-config` still uses the Codex home for authentication, and that `--ephemeral` suppresses session-file persistence. Neither `CODEX_API_KEY` nor `OPENAI_API_KEY` was present in the launch environment. Only presence was checked. No authentication file was opened. The documented default reuses saved CLI authentication, which can refresh credentials in place. A fresh disposable Codex home would avoid that saved state but has no verified credential source for a successful call. [Codex authentication in non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode#authenticate-in-automation)

The CLI describes `--sandbox read-only` as a control for generated shell commands. The Windows sandbox documentation likewise describes enforcement on commands and their children. Neither establishes that the launching CLI process can write only inside the disposable directory or that its own startup cannot read outside it. `--ask-for-approval never` prevents approval requests and does not supply that missing boundary. [Windows sandbox](https://learn.chatgpt.com/docs/windows/windows-sandbox)

A live run requires a credential source scoped to that process and a verified boundary for CLI runtime writes and generated commands, along with a bounded process lifetime. This stage ended at preflight under the user's stop condition.
