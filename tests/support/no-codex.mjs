import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const system = process.env.SystemRoot ?? 'C:\Windows'
const app = process.env.ProgramFiles ?? 'C:\Program Files'
const fixture = fileURLToPath(new URL('./windows-job-fixture.ps1', import.meta.url))
const production = fileURLToPath(new URL('../../src/windows-job.ps1', import.meta.url))
const quality = fileURLToPath(new URL('../../src/quality-job.ps1', import.meta.url))
const normalize = value => path.resolve(value).toLowerCase()
const node = normalize(process.execPath)
const powershell = normalize(path.join(system, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'))
const git = normalize(path.join(app, 'Git', 'cmd', 'git.exe'))

for (const method of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) {
  const original = childProcess[method]
  childProcess[method] = function (file, args, options, ...rest) {
    const target = normalize(file)
    const script = args?.[args.indexOf('-File') + 1]
    const approvedPowerShell = target === powershell && typeof script === 'string' &&
      [fixture, production, quality].some(candidate => normalize(candidate) === normalize(script))
    if ((target !== node && target !== git && !approvedPowerShell) || options?.shell ||
        args?.some(value => /(?:^|[\/])codex(?:\.exe|\.cmd|\.ps1)?(?:$|["\s])/i.test(value))) {
      throw new Error(`TEST_PROCESS_DENIED: ${method} only permits fixture processes`)
    }
    return original.call(this, file, args, options, ...rest)
  }
}
for (const method of ['exec', 'execSync', 'fork']) {
  childProcess[method] = () => { throw new Error('TEST_PROCESS_DENIED: shell execution and fork are disabled') }
}
syncBuiltinESMExports()
