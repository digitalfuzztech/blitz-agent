import { createHash } from 'node:crypto'
import { closeSync, fstatSync, lstatSync, openSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { assert, canonical, contains } from './contract.ts'
import { checkSchema } from './schema.ts'
import { requireIsolatedExecution } from './execution-policy.ts'
import { delegationEvidence } from './delegation-evidence.ts'

export const PINNED_CLI = String.raw`C:\Users\Aashish Risal\AppData\Local\JetBrains\PhpStorm2026.2\acp-agents\codex-acp\2.18.0\node_modules\.bin\codex.cmd`
export const PINNED_VERSION = '0.180.0'
const launcherHash = '2B3DD1940B0BEDFCB54528A42694A6A85FDAC196EA877115419A25381ED1005F'
const maxBytes = 1024 * 1024
export const digest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex')

export type ProcessIdentity = { executionId: string; pid: number; created: string }
type Receipt = ProcessIdentity & { version: 2; activeProcesses: 0; exitCode: number; terminated: boolean; resumed: boolean;
  reason: 'exited' | 'timeout' | 'controller-lost' | 'heartbeat-lost' | 'cancelled' }
type LaunchFile = { path: string; hash: string }
export type Launch = { application: string; commandLine: string; cwd: string; directory: string; env: NodeJS.ProcessEnv;
  files?: LaunchFile[] }
export type Capture = {
  stdout: Buffer; stderr: Buffer; overflow: boolean; reason: 'timeout' | 'cancelled' | 'overflow' | null
  signal: NodeJS.Signals | null; supervisorExit: number | null; elapsedMs: number
  identity: ProcessIdentity | null; receipt: Receipt | null
}

// Pure CreateProcess argument quoting retained for fixture verification.
export function windowsArgument(value: string) {
  assert(!value.includes('\0'), 'INVALID_ARGUMENT', 'Windows arguments cannot contain NUL.')
  return '"' + value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"'
}

function fileHash(file: string) {
  const fd = openSync(file, 'r')
  try {
    const hash = createHash('sha256')
    const chunk = Buffer.allocUnsafe(1024 * 1024)
    let count: number
    while ((count = readSync(fd, chunk)) !== 0) hash.update(chunk.subarray(0, count))
    return hash.digest('hex')
  } finally { closeSync(fd) }
}

export function verifyPinnedFiles(): LaunchFile[] {
  const modules = path.dirname(path.dirname(PINNED_CLI))
  const node = path.resolve(modules, '../../../.runtimes/node/24.13.0/node.exe')
  const vendor = path.join(modules, '@openai/codex-win32-x64')
  const files = [
    [PINNED_CLI, launcherHash],
    [node, 'D14BA95CDCE1EF7DC9AD3AC74949CA5DB38B27378EE30F30A23CF26F9E875A11'],
    [path.join(modules, '@openai/codex/bin/codex.js'), 'F9B71B1AA583CE0044F5B064997068DB96696706E1922EFF0DD071E25D9E6004'],
    [path.join(modules, '@openai/codex/package.json'), 'DEDA8BE0BF268351C41EE8D9BE3210C1AE0AEEAFED382992B7751F151EA9B067'],
    [path.join(vendor, 'package.json'), '1749858FA65DC743813DD8E2F23F96CD8DCA06BF3572491A7E84241200525B9A'],
    [path.join(vendor, 'vendor/x86_64-pc-windows-msvc/bin/codex.exe'), '1CED3037C27AB68BD7E53E7EF5801293FEA743EC7474B6318D2788C8D0BBF9A2']
  ].map(([file, hash]) => ({ path: file, hash: hash.toLowerCase() }))
  assert(process.arch === 'x64' && canonical(process.execPath) === canonical(node), 'CLI_RUNTIME', 'Use the pinned JetBrains Node runtime.')
  try {
    lstatSync(path.join(path.dirname(PINNED_CLI), 'node.exe'))
    throw new Error('An unexpected wrapper-local Node executable would override the pinned runtime.')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  for (const file of files) {
    const resolved = canonical(file.path)
    assert(contains(file.path, resolved) && contains(resolved, file.path) && fileHash(resolved) === file.hash,
      'CLI_IDENTITY', `Pinned execution file path or SHA-256 changed: ${file.path}`)
  }
  return files
}

export function verifyPinnedCli(): never {
  return requireIsolatedExecution()
}

export function isolatedHome(directory: string) {
  assert(typeof directory === 'string', 'AUTH_ISOLATION', 'Supply the isolated temporary Codex home.')
  const home = canonical(directory)
  const temp = canonical(process.env.TEMP ?? '')
  assert(home !== temp && contains(temp, home) && /^codex-factory-auth-[a-f0-9]{32}$/i.test(path.basename(home)),
    'AUTH_ISOLATION', 'Use the prepared temporary Codex home under Windows TEMP.')
  for (const name of ['auth.json', 'config.toml']) regularArtifact(home, name)
  assert(readFileSync(path.join(home, 'config.toml'), 'utf8').trim() === 'cli_auth_credentials_store = "file"',
    'AUTH_ISOLATION', 'The isolated Codex home must contain only the approved file-store setting.')
  return home
}

export function regularArtifact(root: string, name: string) {
  assert(typeof name === 'string' && /^\.?[a-z0-9][a-z0-9_.-]*$/i.test(name) && !name.endsWith('.'),
    'UNSAFE_ARTIFACT', 'An artifact must be a simple relative filename.')
  const expected = path.join(root, name)
  const stat = lstatSync(expected)
  assert(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && contains(root, canonical(expected)),
    'UNSAFE_ARTIFACT', `Artifact must be a regular, unlinked file: ${name}`)
  assert(stat.size <= maxBytes, 'OUTPUT_LIMIT', `Artifact exceeds 1 MiB: ${name}`)
  return expected
}

export function directoryIdentity(dir: string) {
  assert(canonical(dir) === dir, 'EXECUTION_PATH_CHANGED', 'Execution directory now resolves to a different path.')
  const entry = statSync(dir, { bigint: true })
  assert(entry.isDirectory(), 'EXECUTION_PATH_CHANGED', 'Execution path is no longer a directory.')
  return `${entry.dev}:${entry.ino}`
}

export function artifactBytes(root: string, name: string) {
  const directory = directoryIdentity(root)
  const filename = regularArtifact(root, name)
  const expected = lstatSync(filename, { bigint: true })
  const fd = openSync(filename, 'r')
  try {
    const opened = fstatSync(fd, { bigint: true })
    assert(opened.isFile() && opened.nlink === 1n && opened.size <= BigInt(maxBytes) &&
      opened.dev === expected.dev && opened.ino === expected.ino,
    'UNSAFE_ARTIFACT', 'Opened artifact differs from the checked file.')
    const bytes = Buffer.alloc(Number(opened.size) + 1)
    let count = 0
    while (count < bytes.length) {
      const size = readSync(fd, bytes, count, bytes.length - count, null)
      if (!size) break
      count += size
    }
    const after = fstatSync(fd, { bigint: true })
    const named = lstatSync(regularArtifact(root, name), { bigint: true })
    assert(count === Number(opened.size) && after.size === opened.size && after.mtimeNs === opened.mtimeNs &&
      after.ctimeNs === opened.ctimeNs && opened.dev === named.dev && opened.ino === named.ino &&
      directoryIdentity(root) === directory,
    'ARTIFACT_CHANGED', 'Artifact or directory identity changed during validation.')
    return bytes.subarray(0, count)
  } finally { closeSync(fd) }
}

function readRecord(root: string, name: string): any {
  try { return JSON.parse(artifactBytes(root, name).toString('utf8')) } catch { return null }
}

export function readTermination(root: string) {
  const identity = readRecord(root, 'process.json') as ProcessIdentity | null
  const receipt = readRecord(root, 'receipt.json') as Receipt | null
  const matched = identity && receipt && Number.isSafeInteger(identity.pid) && identity.pid > 0 &&
    identity.executionId === path.basename(root) && receipt.executionId === identity.executionId &&
    typeof identity.created === 'string' && /^\d+$/.test(identity.created) && receipt.version === 2 &&
    receipt.activeProcesses === 0 && typeof receipt.resumed === 'boolean' &&
    receipt.pid === identity.pid && receipt.created === identity.created &&
    Number.isSafeInteger(receipt.exitCode) && receipt.exitCode >= 0 && receipt.exitCode <= 0xffffffff &&
    (receipt.reason === 'exited' ? receipt.resumed && receipt.terminated === false :
      ['timeout', 'controller-lost', 'heartbeat-lost', 'cancelled'].includes(receipt.reason) && receipt.terminated === true)
  return { identity, receipt: matched ? receipt : null }
}

export function codexLaunch(..._blockedArguments: unknown[]): never {
  return requireIsolatedExecution()
}

export async function supervise(..._blockedArguments: unknown[]): Promise<never> {
  return requireIsolatedExecution()
}

// Persist event metadata, never model messages, tool arguments or raw stderr.
export function parseWriterFinal(text:string, reviewedLocal=false) {
  const fenced=reviewedLocal && /^\s*```json\s*\r?\n([\s\S]*?)\r?\n```\s*$/i.exec(text)
  return JSON.parse(fenced ? fenced[1] : text)
}

export function assess(capture: Capture, directory: string, schema: any, writable = false,
  planning?: { specialists: 0 | 1; requireIdentifiedStatus?: boolean },
  controlledCodeMode = false, reviewedLocal = false) {
  const events: Record<string, unknown>[] = []
  let malformed = false
  let unexpected = false
  let sessionId: string | null = null
  let startedTurns = 0
  let completed = 0
  let lastType: unknown
  let finalEvent: string | null = null
  let usage: Record<string, number> | null = null
  const unexpectedItemTypes = new Set<string>()
  const unexpectedToolNames = new Set<string>()
  // Codex 0.180.0 emits an outer tool_call/exec pair in Code Mode, in
  // addition to the typed local command or file-change events. Treat the
  // envelope as protocol metadata, not permission to use arbitrary tools.
  const execEnvelopes = new Map<string, { completedLocalItem: boolean }>()
  const seenExecIds = new Set<string>()
  // Only the managed, authenticated synthetic native path opts in. An exec
  // envelope is itself a known Code Mode runtime event, not an attestation
  // of all nested actions. Zero projected children is a metadata category,
  // not proof of no tool activity. MXC and independent manifest/gate checks
  // remain mandatory; unknown emitted tools and broken pairing still fail.
  const codeMode = { paired: 0, withProjectedActivity: 0, withoutProjectedActivity: 0 }
  const projectedActivity = () => {
    for (const envelope of execEnvelopes.values()) envelope.completedLocalItem = true
  }
  const localTools = new Set(['apply_patch', 'shell_command', 'exec_command', 'local_shell', 'write_stdin'])
  const itemTypes = ['agent_message', 'reasoning',
    ...(writable || planning ? ['command_execution', 'todo_list'] : []), ...(writable ? ['file_change'] : [])]
  const delegates = delegationEvidence(planning?.specialists ?? 0, planning?.requireIdentifiedStatus)
  const safeName = (value: unknown) => typeof value === 'string' && /^[a-zA-Z][a-zA-Z0-9_.:-]{0,95}$/.test(value)
    ? value : 'unrecognized'
  const protocolStatus = (value: unknown) =>
    ['in_progress', 'completed', 'failed', 'interrupted', 'pending_init', 'running', 'errored', 'shutdown', 'not_found'].includes(String(value))
      ? String(value) : 'unrecognized'
  const activityKind = (value: unknown) =>
    ['started', 'interacted', 'interrupted', 'completed'].includes(String(value)) ? String(value) : 'unrecognized'
  function rejectItem(type: string, tool?: string) {
    unexpected = true
    unexpectedItemTypes.add(type)
    if (tool !== undefined) unexpectedToolNames.add(tool)
  }
  for (const line of capture.stdout.toString('utf8').split(/\r?\n/)) {
    if (!line.trim()) continue
    try {
      const event = JSON.parse(line)
      if (!event || typeof event.type !== 'string') throw new Error()
      lastType = event.type
      const known = ['thread.started', 'turn.started', 'turn.completed', 'turn.failed',
        'item.started', 'item.updated', 'item.completed', 'error'].includes(event.type)
      if (!known || ['error', 'turn.failed'].includes(event.type)) unexpected = true
      if (event.type === 'thread.started') {
        if (planning?.requireIdentifiedStatus && (sessionId || events.length)) unexpected = true
        else if (typeof event.thread_id === 'string' && /^[0-9a-f-]{36}$/i.test(event.thread_id)) sessionId = event.thread_id
      }
      if (event.type === 'turn.started') startedTurns++
      if (planning?.requireIdentifiedStatus && event.type.startsWith('item.') &&
          (startedTurns !== 1 || completed !== 0 || !sessionId)) unexpected = true
      if (event.type === 'turn.completed') {
        completed++
        usage = Object.fromEntries(['input_tokens', 'cached_input_tokens', 'output_tokens', 'reasoning_output_tokens']
          .filter(key => Number.isSafeInteger(event.usage?.[key]) && event.usage[key] >= 0)
          .map(key => [key, event.usage[key]]))
      }
      const isItem = event.type.startsWith('item.')
      const type = event.item?.type
      const itemType = typeof type === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(type) ? type : 'unrecognized'
      const toolName = ['tool_call', 'collab_tool_call'].includes(type) ? safeName(event.item?.tool) :
        type === 'function_call_output' ? safeName(event.item?.name) : undefined
      if (isItem) {
        if (type === 'sub_agent_activity' && planning) {
          if (!delegates.acceptActivity(event)) rejectItem(itemType)
        } else if (type === 'collab_tool_call' && planning) {
          if (!delegates.accept(event, sessionId)) rejectItem(itemType, safeName(event.item?.tool))
          else if (controlledCodeMode && event.type === 'item.completed') projectedActivity()
        } else if ((writable || planning) && type === 'tool_call' && toolName === 'exec') {
          const id = event.item?.id
          if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) rejectItem(itemType, toolName)
          else if (event.type === 'item.started' && !seenExecIds.has(id) && execEnvelopes.size === 0) {
            seenExecIds.add(id)
            execEnvelopes.set(id, { completedLocalItem: false })
          } else if (event.type === 'item.completed' && execEnvelopes.has(id)) {
            const projected = execEnvelopes.get(id)!.completedLocalItem
            if (!projected && !controlledCodeMode) rejectItem(itemType, toolName)
            codeMode.paired++
            if (projected) codeMode.withProjectedActivity++
            else codeMode.withoutProjectedActivity++
            execEnvelopes.delete(id)
          } else rejectItem(itemType, toolName)
        } else if ((writable || planning && toolName !== 'apply_patch') && type === 'tool_call' && toolName && localTools.has(toolName) &&
                   event.type === 'item.completed') {
          // The pinned protocol can emit a named raw local-tool completion
          // when no richer typed event exists. Native MXC and independent
          // workspace verification still enforce the approved write scope.
          if (controlledCodeMode) projectedActivity()
        } else if (!itemTypes.includes(type)) {
          rejectItem(itemType, toolName)
        } else if (event.type === 'item.completed' && ['command_execution', 'file_change'].includes(type)) {
          projectedActivity()
        }
      }
      if (event.type === 'item.completed' && event.item?.type === 'agent_message') {
        finalEvent = typeof event.item.text === 'string' ? event.item.text : null
      }
      events.push({ type: known ? event.type : 'unknown', ...(isItem && !['agent_message', 'reasoning'].includes(type) ? { itemType } : {}),
        ...(toolName !== undefined ? { toolName } : {}),
        // Persist bounded protocol metadata, not child IDs, messages, prompts,
        // arguments or raw output. This is enough to diagnose future wire changes.
        ...(type === 'collab_tool_call' ? { status: protocolStatus(event.item?.status),
          receiverCount: Array.isArray(event.item?.receiver_thread_ids) ? event.item.receiver_thread_ids.length : null,
          agentStates: event.item?.agents_states && typeof event.item.agents_states === 'object' && !Array.isArray(event.item.agents_states)
            ? Object.values(event.item.agents_states).slice(0, 8).map((state: any) => protocolStatus(state?.status)) : null
        } : {}),
        ...(type === 'sub_agent_activity' ? { kind: activityKind(event.item?.kind) } : {}) })
    } catch { malformed = true }
  }
  if (execEnvelopes.size) rejectItem('tool_call', 'exec')
  if (planning?.requireIdentifiedStatus && (startedTurns !== 1 || !sessionId)) unexpected = true
  const delegation = delegates.summary()
  if (delegation.pending || delegation.spawned !== delegation.completed) rejectItem('collab_tool_call')
  if (delegates.hasOpenActivity()) rejectItem('sub_agent_activity')
  let final: unknown
  let finalBytes: Buffer | undefined
  let outputState = 'valid'
  try {
    finalBytes = artifactBytes(directory, 'final.json')
    final = parseWriterFinal(finalBytes.toString('utf8'),reviewedLocal)
    if (checkSchema(final, schema).length) outputState = 'invalid-output'
  } catch (error) {
    outputState = (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing-output' : 'invalid-output'
  }
  let matches = false
  try { matches = finalEvent !== null && isDeepStrictEqual(parseWriterFinal(finalEvent,reviewedLocal), final) } catch {}
  const supervisorReason = capture.receipt?.reason
  const outcome = !capture.receipt ? 'unreconciled' : capture.overflow ? 'overflow' : capture.reason ?? (
    supervisorReason && supervisorReason !== 'exited' ? supervisorReason :
    capture.receipt.terminated ? 'cancelled' :
    capture.receipt.exitCode !== 0 || capture.supervisorExit !== 0 || capture.signal ? 'process-failed' :
    malformed ? 'malformed-jsonl' : unexpected ? 'unexpected-events' :
    completed !== 1 || lastType !== 'turn.completed' || finalEvent === null ? 'missing-final-event' :
    outputState !== 'valid' ? outputState : !matches ? 'final-mismatch' :
      reviewedLocal && (final as any)?.status==='blocked' ? 'model-blocked' : 'completed')
  writeFileSync(path.join(directory, 'events.jsonl'), events.map(event => JSON.stringify(event)).join('\n') + '\n', { flag: 'wx' })
  const diagnostics = new Set<string>()
  for (const line of capture.stderr.toString('utf8').split(/\r?\n/)) {
    if (/collab spawn failed|spawn_agent.*(?:error|fail)/i.test(line)) {
      diagnostics.add('native specialist spawn failed')
      if (/no thread with id|no rollout found|failed to load model context/i.test(line)) diagnostics.add('native specialist parent thread/rollout unavailable')
      if (/thread limit|agent limit|capacity/i.test(line)) diagnostics.add('native specialist capacity limit')
      if (/invalid arguments|invalid type|missing field/i.test(line)) diagnostics.add('native specialist argument error')
    }
    if (/sandbox/i.test(line)) diagnostics.add('sandbox diagnostic')
    if (/auth|login|401|403/i.test(line)) diagnostics.add('authentication or authorization diagnostic')
    if (/429|rate.limit/i.test(line)) diagnostics.add('rate-limit diagnostic')
    if (/network|connect|timeout/i.test(line)) diagnostics.add('connectivity diagnostic')
  }
  writeFileSync(path.join(directory, 'stderr.log'),
    [`Captured ${capture.stderr.length} bytes. Raw diagnostic text withheld.`, ...diagnostics, ''].join('\n'), { flag: 'wx' })
  return { outcome, exitCode: capture.receipt?.exitCode ?? null, signal: capture.signal,
    supervisorExit: capture.supervisorExit, elapsedMs: capture.elapsedMs, identity: capture.identity,
    sessionId, usage, eventCount: events.length, malformed, outputState, overflow: capture.overflow,
    terminalCompleted: completed === 1 && lastType === 'turn.completed', finalMatchesEvent: matches,
    unexpectedItemTypes: [...unexpectedItemTypes], unexpectedToolNames: [...unexpectedToolNames], delegation,
    ...(planning?.requireIdentifiedStatus ? { delegationPolicy: 'targeted-child-status' } : {}),
    ...(controlledCodeMode ? { codeModePolicy: 'controlled-native-projected-metadata', codeMode } : {}),
    effectsUncertain: malformed || unexpected || ['unreconciled', 'timeout', 'overflow', 'cancelled',
      'controller-lost', 'heartbeat-lost', 'missing-final-event'].includes(outcome) ||
      (outcome === 'process-failed' && (completed !== 1 || lastType !== 'turn.completed')),
    finalHash: outcome === 'completed' && finalBytes ? digest(finalBytes) : null }
}
