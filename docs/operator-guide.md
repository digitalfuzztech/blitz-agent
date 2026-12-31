# Blitz Agent operator guide

Use Blitz Agent for trusted local projects whose checks fit the approved Windows bindings. Dependency-free Node.js and React/Vite have passed live acceptance. Next.js static export has passed non-model acceptance. Keep one managed execution active across all projects.

For graphical onboarding, project conversations, task approvals and delivery review, use the [local graphical workspace](graphical-workspace.md).

## Set up the terminal

Open the factory root in PhpStorm and use its PowerShell terminal. Use the exact pinned JetBrains Node runtime and Codex launcher already configured for this workstation. To select the existing runtime without editing global PATH, use:

```powershell
$blitzRuntime = Join-Path $env:LOCALAPPDATA 'JetBrains\PhpStorm2026.2\acp-agents\.runtimes\node\24.13.0'
$env:PATH = "$blitzRuntime;$env:PATH"
npm test
```

Supply the path to an existing dedicated, signed-in Codex home in `BLITZ_AUTH_HOME` or at the command prompt. To prepare a new isolated home, sign in with the pinned launcher:

```powershell
$blitzHome = Join-Path (Resolve-Path (Join-Path $env:LOCALAPPDATA 'Temp')).Path ('codex-factory-auth-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $blitzHome | Out-Null
Set-Content -LiteralPath (Join-Path $blitzHome 'config.toml') -Value 'cli_auth_credentials_store = "file"' -Encoding Ascii
$blitzCli = Join-Path $env:LOCALAPPDATA 'JetBrains\PhpStorm2026.2\acp-agents\codex-acp\2.18.0\node_modules\.bin\codex.cmd'
$previousCodexHome = $env:CODEX_HOME
try {
    $env:CODEX_HOME = $blitzHome
    & $blitzCli login --device-auth
    if ($LASTEXITCODE -ne 0) { throw 'Dedicated Codex login did not complete.' }
    & $blitzCli login status
    if ($LASTEXITCODE -ne 0) { throw 'Dedicated Codex login was not verified.' }
    $env:BLITZ_AUTH_HOME = $blitzHome
} finally {
    $env:CODEX_HOME = $previousCodexHome
}
```

Keep the auth home outside repositories and private. The factory binds an approved task to that directory identity. Preserve it while a task is queued, claimed, or eligible for recovery. [Codex login reference](https://developers.openai.com/codex/cli/reference#codex-login)

## Onboard one project

```powershell
node src/cli.ts project new D:\Programming\my-node-app
node src/cli.ts project onboard D:\Programming\existing-app
node src/cli.ts project list
node src/cli.ts project status <project-id>
```

Choose one of `new` or `onboard`. By default, `new` creates a dependency-free Node starter in a missing or empty folder. Use `onboard` for existing code. Both show the proposed copy, instructions, stack, writable application directories, verification gates, time and repair limits before making the managed Git worktree. Put tests and build configuration outside writable application directories.

### Start a new React, Vite and TypeScript application

From the factory terminal, run this when the Digital Fuzz requirements are ready:

```powershell
node src/cli.ts project new 'D:\Programming\blitz-agent-projects\thedigitalfuzz' --react
```

Enter the complete requirement at the prompt, or pass it as one quoted argument after `--react`. The target may already exist and must be completely empty. Blitz Agent creates the starter, installs the pinned public npm dependencies into a separate factory allocation with lifecycle scripts disabled, registers the managed Git worktree, and uses the existing scheduler. Edits appear in the managed worktree printed by the command. The original starter directory is kept as the source.

Review the single approval for the files, `src/` write scope, npm install, dedicated authentication home, host Edge boundary, time budget and repair limit. The bundled responsive-interface skill is selected by default and can be declined. Choose `run` to dispatch, `enqueue` to verify the starter and queue the development task, `verify` for the supervised checks without a model, or `onboard` to register without creating a task. Later development on the registered project uses `develop`.

The protected gates run strict TypeScript checking, a real Vite production build, and desktop and mobile Edge checks. Enter a control selector, result selector and expected visible text to define an independent delivery interaction. The starter gets its own smoke checks before development. If you skip the custom interaction, the starter smoke checks remain required in delivery and human review covers the full requirement. The writer sees the accepted checks and cannot modify the check file. Use `task delivery <task-id>`, `task preview <task-id>` and `task review-guided <task-id>` to inspect and review the result.

If npm provisioning stops after the scaffold was written, use `project onboard` on that directory to review and retry provisioning. Starter creation refuses to overwrite an existing file.

For an approved npm project, reuse the installed Windows dependencies or explicitly choose locked public-registry provisioning with scripts disabled. The original checkout stays outside execution. For a browser application, provide reviewed `blitz.browser.json` with the export directory, route, desktop and mobile viewports, and checks for a real interaction. Use `approve-browser` to authorize the fixed host-side Edge gate for that trusted project. For example:

```json
{
  "output": "dist",
  "route": "/",
  "viewports": [{"width": 1440, "height": 900}, {"width": 390, "height": 844}],
  "checks": [
    {"op": "text", "target": "h1", "expected": "Inventory"},
    {"op": "click", "target": "#show", "expected": null},
    {"op": "visible", "target": "#count", "expected": true}
  ]
}
```

Keep acceptance criteria independent of the writer. If a contract, test, scope or binding needs to change, review the new inputs and onboard a fresh allocation. Existing registrations and delivery evidence remain available.

## Submit and follow work

```powershell
node src/cli.ts develop <project-id> "Describe the change and the behavior that should remain intact"
node src/cli.ts project verify <project-id>
node src/cli.ts queue status
node src/cli.ts scheduler run 1
node src/cli.ts scheduler stop
```

`develop` accepts one requirement and one scoped task decision. Choose `run` for foreground dispatch or `enqueue` for later scheduling. If a package snapshot lacks passing preflight evidence, the guided command first runs non-model verification for the exact approved snapshot. It submits development only after that succeeds. `project verify` can also run those gates independently. Use `scheduler run 1` to dispatch one eligible queued task and `scheduler stop` from another terminal to let the current task drain. Ctrl+C requests supervised cancellation.

The controller binds project instructions, tool commands, writable directories and budget to the task. Simple projects can use an inline plan. New guided contracts with approved optional skills or conditional delegation use a read-only planning phase to select relevant skills and decide whether one native read-only specialist is useful. A separate writer implements the plan. Eligible deterministic failures can use the approved repair allowance and remaining time. Project status and queue status show progress, dependencies, held claims, review state and usage where available.

## Review, preview and recover

```powershell
node src/cli.ts task delivery <task-id>
node src/cli.ts task preview <task-id>
node src/cli.ts task review-guided <task-id>
node src/cli.ts task stale
node src/cli.ts task resume-guided <task-id>
node src/cli.ts task review-effects <task-id>
```

`task delivery` shows the worktree, project instructions, changed files, gate results, artifacts, screenshots and next lifecycle action. Inspect the changed files with PhpStorm. For a passing static web export, `task preview` rechecks retained build and browser evidence and serves the built files on loopback for up to two minutes. Open the printed URL for a trusted delivery. This operator preview uses the browser you open. The automated gate separately uses a dedicated supervised Edge profile. Stop the preview with Ctrl+C.

Approve only after inspecting the delivery. Approval revalidates the task revision, workspace snapshot and gate evidence. It records the result in SQLite while keeping the delivered code in its worktree. Applying changes to the original project is a separate operator action.

After interruption, check `queue status`. The scheduler can resume a supported verified writer checkpoint, and `task resume-guided` can request that same deterministic continuation explicitly. A stale uncertain execution keeps its hold. Use `task review-effects` only after inspecting termination and effects. A reviewed failure remains failed, and a rejected delivery does not automatically start another model run.

## Skills and IDE integration

```powershell
node src/cli.ts skill discover <reviewed-github-checkout>
node src/cli.ts skill import <reviewed-github-checkout> <original-project-root>
node src/cli.ts skill list <project-id>
```

Discovery lists Markdown skill paths from a pinned local HTTPS GitHub checkout. Import shows the candidate and requires approval. It installs Markdown and provenance under the original project's `.agents/skills/`. Choose the reviewed candidate during onboarding to register its revision and integrity in that managed contract. The planner can select from that catalogue, and the controller loads only the selected instructions. Repository download, dependency execution, and shared/global skill changes are separate decisions. See [skill management](skill-management.md).

Run the factory commands in PhpStorm Terminal and open the reported worktree with **File | Open** for source review. The local PhpStorm connection was verified by reading the factory's module. Air documents Agent Sessions and Git worktree views. Factory-launched CLI session visibility in Air remains unverified, so use the CLI for authoritative queue and delivery state. [PhpStorm Terminal](https://www.jetbrains.com/help/phpstorm/terminal-emulator.html) · [Open projects](https://www.jetbrains.com/help/phpstorm/open-close-and-move-projects.html) · [Air sessions and worktrees](https://www.jetbrains.com/help/air/air-in-ides-start-a-session.html)

Keep reusable code under `src/`, tests under `tests/`, SQLite in `.factory-state/`, and managed copies, worktrees and evidence under their separate allocations in `.factory-tmp/`. The ignore rules exclude new local allocations and state files from accidental staging. Tracked historical records and referenced artifacts are retained. Use the [project status report](project-status-report.md) to check verified scope before approving a new stack.
