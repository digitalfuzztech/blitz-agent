import { isolatedHome, PINNED_VERSION } from './execution-adapter.ts'
import { assert } from './contract.ts'

// Keep the provider and execution-home boundary on the host. A validated
// directory binding does not establish sign-in or model entitlement.
export const cliProvider = {
  executionHome() {
    assert(process.env.BLITZ_AUTH_HOME,'AUTH_ISOLATION','Set BLITZ_AUTH_HOME to the approved dedicated Codex home before starting a task.')
    return isolatedHome(process.env.BLITZ_AUTH_HOME)
  },
  status() {
    let executionHome = 'not-configured'
    if (process.env.BLITZ_AUTH_HOME) {
      try { this.executionHome(); executionHome = 'dedicated-home-validated' }
      catch { executionHome = 'invalid-home' }
    }
    return { provider:'Codex CLI', version:PINNED_VERSION, executionHome, signIn:'check-in-terminal',
      accountAllowance:'unavailable', accountReset:'unavailable', appServer:'disabled' }
  }
}
