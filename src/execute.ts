import { requireIsolatedExecution } from './execution-policy.ts'
import type { FactoryStore } from './store.ts'

export async function executeTask(_store: FactoryStore, _id: string, _input: {
  revision: number; owner: string; authHome: string; costReviewed?: boolean
}, _signal?: AbortSignal): Promise<never> {
  return requireIsolatedExecution()
}
