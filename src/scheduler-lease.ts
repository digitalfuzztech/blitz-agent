import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { assert } from './contract.ts'

type Lease = { token: string; started: number; renewed: number; stop: boolean }
const duration = 15_000

function read(db: DatabaseSync): Lease | undefined {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'scheduler_control'").get()) return
  const row = db.prepare('SELECT data FROM scheduler_control WHERE id = 1').get()
  return row && JSON.parse(String(row.data))
}

function write(db: DatabaseSync, lease: Lease) {
  db.prepare('INSERT OR REPLACE INTO scheduler_control VALUES (1, ?)').run(JSON.stringify(lease))
}

function current(lease: Lease | undefined, now: number) {
  return lease !== undefined && now - lease.renewed < duration
}

export function leaseStatus(db: DatabaseSync, now: number) {
  const lease = read(db)
  if (!lease) return { state: 'idle' as const }
  const state = !current(lease, now) ? 'expired' : lease.stop ? 'draining' : 'running'
  return { state, startedAt: new Date(lease.started).toISOString(), renewedAt: new Date(lease.renewed).toISOString() }
}

// Mutations and admission run inside the store's BEGIN IMMEDIATE transactions.
export function acquireLease(db: DatabaseSync, now: number) {
  assert(!current(read(db), now), 'SCHEDULER_BUSY', 'Another scheduler is running or draining in this registry.')
  db.exec('CREATE TABLE IF NOT EXISTS scheduler_control (id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL)')
  const token = randomUUID()
  write(db, { token, started: now, renewed: now, stop: false })
  return token
}

export function ownLease(db: DatabaseSync, token: string, now: number) {
  const lease = read(db)
  assert(lease?.token === token && current(lease, now), 'SCHEDULER_FENCED', 'The scheduler lease expired or was replaced.')
  return lease
}

export function renewLease(db: DatabaseSync, token: string, now: number) {
  const lease = ownLease(db, token, now)
  write(db, { ...lease, renewed: now })
  return lease.stop
}

export function stopLease(db: DatabaseSync, now: number) {
  const lease = read(db)
  if (lease && current(lease, now)) write(db, { ...lease, stop: true })
  return leaseStatus(db, now)
}

export function releaseLease(db: DatabaseSync, token: string) {
  if (read(db)?.token === token) db.exec('DELETE FROM scheduler_control WHERE id = 1')
}
