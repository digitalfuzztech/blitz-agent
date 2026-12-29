import { FactoryStore } from '../../src/store.ts'
import type { Capture, ProcessIdentity } from '../../src/execution-adapter.ts'

export class FixtureStore extends FactoryStore {
  beginFixture(id: string, input: { revision: number; owner: string; authHome: string; costReviewed?: boolean }) {
    return this.beginFixtureExecution(id, input)
  }
  seal(id: string, token: string, executionId: string) {
    return this.sealFixtureExecutionDirectory(id, token, executionId)
  }
  progress(id: string, token: string, executionId: string, identity: ProcessIdentity | null, bytes: number) {
    return this.fixtureExecutionProgress(id, token, executionId, identity, bytes)
  }
  finish(id: string, token: string, executionId: string, capture: Capture | null) {
    return this.finishFixtureExecution(id, token, executionId, capture)
  }
  abandon(id: string, token: string, executionId: string) {
    return this.abandonFixturePreparation(id, token, executionId)
  }
  reconcile(id: string, revision: number, capture: Capture | null, reviewed: boolean, reason: string) {
    return this.reconcileFixtureExecution(id, revision, capture, reviewed, reason)
  }
}
