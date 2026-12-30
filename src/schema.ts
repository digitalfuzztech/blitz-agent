type Schema = {
  type?: string
  const?: unknown
  enum?: unknown[]
  anyOf?: Schema[]
  properties?: Record<string, Schema>
  required?: string[]
  additionalProperties?: boolean
  items?: Schema
  minLength?: number
  pattern?: string
  minItems?: number
  maxItems?: number
  minimum?: number
  maximum?: number
}

const string: Schema = { type: 'string', minLength: 1 }
const bool: Schema = { type: 'boolean' }
const integer = (minimum: number, maximum = Number.MAX_SAFE_INTEGER): Schema =>
  ({ type: 'integer', minimum, maximum })
const amount: Schema = { type: 'number', minimum: 0 }
const positive = integer(1)
const array = (items: Schema): Schema => ({ type: 'array', items })
const strings = array(string)
const choice = (...values: string[]): Schema => ({ enum: values })
const nullable = (value: Schema): Schema => ({ anyOf: [value, { type: 'null' }] })
const object = (properties: Record<string, Schema>): Schema =>
  ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })
const browserChecks = array(object({op:choice('click','tab','space','focus','visible','count','text'),target:string,
  expected:nullable({anyOf:[string,integer(0,1000),bool]})}))
const execution = object({
  tool_id: string, cwd: string, sandbox: choice('read-only', 'workspace-write'), approval: choice('never'),
  timeout_seconds: integer(1, 3600), schema_file: string, result_gate: nullable(string)
})
const status = choice('verified', 'unconfigured', 'experimental', 'install-required', 'unknown')
const controlledNative = object({
  version: { const: 1 },
  writes: array(object({ path: string, operation: choice('modify') })),
  checks: array(object({ gate: string, path: string, sha256: string }))
})

const baseSchema = object({
    schema_version: { const: 1 },
    contract_revision: string,
    project: object({ id: string, name: string, root: string, repository: nullable(object({
      vcs: string, remote_identity: nullable(string), base_ref: nullable(string)
    })) }),
    purpose: object({ type: string, objectives: strings, deliverables: strings, exclusions: strings }),
    stack: object({ status: choice('existing', 'selected', 'undecided'),
      components: array(object({ name: string, version_constraint: nullable(string), role: string })),
      prerequisites: strings }),
    instructions: object({ project_files: strings, architecture_files: strings,
      factory_policy_ref: string, factory_policy_revision: string }),
    capabilities: array(object({ id: string, required: bool, status,
      evidence_ref: nullable(string), verification_date: nullable(string) })),
    expertise: object({
      skills: array(object({ id: string, scope: choice('shared', 'project'), revision: string,
        catalogue_ref: string, required: bool })),
      delegation: object({ mode: choice('conditional', 'disabled'), max_concurrent_agents: positive,
        selection_criteria: strings })
    }),
    tools: array(object({ id: string, kind: string, executable_or_integration_ref: string,
      version: nullable(string), status, permitted_operations: strings })),
    commands: array(object({ id: string, executable: string, args: array({ type: 'string' }),
      cwd: string, timeout_seconds: positive, environment_refs: strings })),
    quality: object({
      gates: array(object({ id: string, required: bool, command_ref: nullable(string),
        procedure_ref: nullable(string), pass_criteria: string, evidence_required: strings })),
      browser_matrix: array(object({ engine: string, channel_policy: string,
        viewport: object({ width: positive, height: positive }), scenarios: strings })),
      visual_baseline_ref: nullable(string), baseline_approver: nullable(string)
    }),
    security: object({ read_roots: strings, write_roots: strings,
      network_policy: object({ default: choice('deny'),
        loopback: object({ bind: choice('127.0.0.1', '::1'), ports: array(integer(1, 65535)) }),
        remote: array(object({ destination: string, purpose: string })),
        model_provider: nullable(string)
      }),
      secret_refs: strings, data_classification: string, sandbox_requirement: string,
      allowed_operations: strings, approval_required_for: strings }),
    isolation: object({ mode: choice('worktree', 'dedicated-copy', 'manual'),
      worktree_parent: nullable(string), max_concurrent_runs: positive,
      resources: array(object({ kind: string, namespace: string, allocation_rule: string })) }),
    limits: object({ max_repair_cycles: integer(0), max_run_seconds: positive,
      cost: object({ currency: string, per_task_cap: nullable(amount), project_period_cap: nullable(amount),
        period: nullable(string), measurement: choice('measured', 'estimated', 'unavailable'),
        enforcement: choice('hard', 'advisory', 'unavailable'),
        unavailable_action: choice('block', 'human-review') }) }),
    reporting: object({ state_root: string, artifact_root: string, retention_days: positive,
      required_event_fields: strings, review_policy: string, escalation_destination: string,
      external_notifications_authorized: bool })
})
export const contractSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Factory project contract v1',
  ...baseSchema,
  properties: { ...baseSchema.properties, execution, controlled_native: controlledNative,
    verification: { anyOf: [object({
      version: { const: 1 },
      input: string,
      expected: object({ heading: string, action: string, details: string }),
      review: bool
    }), object({
      version: { const: 2 },
      files: object({ page: string, fragment: string, stylesheet: string }),
      title: string,
      checks: array(object({ op: choice('click', 'tab', 'space', 'focus', 'visible', 'count', 'text'),
        target: string, expected: nullable({ anyOf: [string, integer(0, 1000), bool] }) })),
      review: bool
    }), object({
      version: {const:3}, write_directories: strings,
      reviewed_files: array(object({path:string,sha256:string})), review: bool
    }), { ...object({
      version: {const:3}, write_directories: strings,
      reviewed_files: array(object({path:string,sha256:string})), review: bool,
      package_entries: array(object({path:string,sha256:string})), browser_required: bool, package_browser_host: {const:true},
      package_browser: {...object({output:choice('dist','build','out'),route:string,
        viewports:array(object({width:positive,height:positive})),
        checks:browserChecks,preflight_checks:browserChecks}),required:['output','route','viewports','checks']}
    }), required:['version','write_directories','reviewed_files','review','package_entries','browser_required'] }] },
    skill_catalogue: array(object({
      id: string, scope: choice('project', 'shared'), revision: string, file: string,
      status: choice('candidate', 'reviewed', 'approved', 'revoked', 'deprecated'),
      provenance: string, sha256: string, gate: string, compatibility: choice('codex-0.180.0'),
      dependencies: strings, permissions: strings
    }))
  }
}

// Evaluates the JSON Schema keywords used by contractSchema.
export function checkSchema(value: unknown, schema: Schema, path = '$'): string[] {
  if (schema.anyOf) {
    return schema.anyOf.some(option => !checkSchema(value, option, path).length)
      ? [] : [`${path}: value does not match any allowed type`]
  }
  if ('const' in schema && value !== schema.const) return [`${path}: expected ${schema.const}`]
  if (schema.enum && !schema.enum.includes(value)) {
    return [`${path}: expected one of ${schema.enum.join(', ')}`]
  }
  if (schema.type === 'object') {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return [`${path}: expected object`]
    const record = value as Record<string, unknown>
    const props = schema.properties ?? {}
    const errors = (schema.required ?? []).filter(key => !Object.hasOwn(record, key))
      .map(key => `${path}.${key}: required`)
    for (const [key, member] of Object.entries(record)) {
      if (Object.hasOwn(props, key)) errors.push(...checkSchema(member, props[key], `${path}.${key}`))
      else if (schema.additionalProperties === false) errors.push(`${path}.${key}: unknown field`)
    }
    return errors
  }
  if (schema.type === 'array') {
    if (!Array.isArray(value)) return [`${path}: expected array`]
    if (value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? Infinity)) {
      return [`${path}: invalid array length`]
    }
    return schema.items ? value.flatMap((item, i) => checkSchema(item, schema.items!, `${path}[${i}]`)) : []
  }
  if (schema.type === 'null') return value === null ? [] : [`${path}: expected null`]
  if (schema.type === 'string') {
    return typeof value === 'string' && [...value].length >= (schema.minLength ?? 0) &&
      (schema.pattern === undefined || new RegExp(schema.pattern).test(value))
      ? [] : [`${path}: invalid string`]
  }
  if (schema.type === 'number' || schema.type === 'integer') {
    if (typeof value !== 'number' || !Number.isFinite(value) ||
        (schema.type === 'integer' && !Number.isSafeInteger(value)) ||
        value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity)) {
      return [`${path}: invalid number`]
    }
  }
  if (schema.type === 'boolean' && typeof value !== 'boolean') return [`${path}: expected boolean`]
  return []
}
