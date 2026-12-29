import { FactoryError } from './contract.ts'

export function requireIsolatedExecution(): never {
  throw new FactoryError('ISOLATED_EXECUTION_UNSUPPORTED',
    'Live execution is disabled until an OS-enforced per-project filesystem and network boundary is verified.')
}
