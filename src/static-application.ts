import { createHash } from 'node:crypto'
import { assert, FactoryError } from './contract.ts'
import { artifactBytes, digest } from './execution-adapter.ts'
import { compileQualityPage } from './quality-page.ts'

const tags = new Set('header nav main section article aside footer div span p h1 h2 h3 h4 ul ol li a form fieldset legend label input button details summary figure figcaption dl dt dd table caption thead tbody th tr td strong em small i b u s mark sub sup abbr code kbd samp time hr br'.split(' '))
const voidTags = new Set(['input', 'hr', 'br'])
const attributes = /^(?:id|class|role|aria-[a-z-]+|data-[a-z0-9-]+|href|type|name|value|for|tabindex|checked|hidden|open|scope)$/
const targetPattern = /^(?:[#.][a-z0-9_-]+|[a-z][a-z0-9-]*)$/i

// Keep model-facing constraints derived from the actual restricted compiler.
export function staticWriterPolicy(config: any) {
  if (config?.version !== 2) return []
  return [
    'Static compiler policy (mandatory): the page and fragment are HTML fragments, not full documents. Include exactly one <!-- content --> marker in the page.',
    `Allowed lowercase HTML tags: ${[...tags].join(', ')}. Close and properly nest all except ${[...voidTags].join(', ')}; no other comments or self-closing syntax.`,
    `Allowed HTML attributes: ${attributes.source}. Double-quoted values only; only hidden, open and checked may be bare. Unique ASCII IDs; href only #local-id on anchors. Inputs checkbox/radio only, buttons button/reset only; no tabindex=-1 on primary controls.`,
    'CSS must be ASCII, no comments, backslash escapes, <, url(), @import, @font-face or image-set(). No scripts, external assets or URLs. Each source <= 48 KiB UTF-8.',
    `The controller will exercise these exact approved browser steps (in order): ${JSON.stringify(config.checks)}. Ensure selectors, labels, visible focus, pointer behavior and layout work. Do not run the controller gates yourself or edit them.`
  ]
}

export function validateStaticPolicy(config: any, writes: { path: string }[]) {
  const files = Object.values(config.files) as string[]
  assert(/^\w[\w-]*\.html$/.test(config.files.page) && /^\w[\w-]*\.html$/.test(config.files.fragment) &&
    /^\w[\w-]*\.css$/.test(config.files.stylesheet) &&
    new Set(files.map(file=>file.toLowerCase())).size === 3 && files.every(file=>writes.some(write=>write.path===file)) &&
    config.title.length <= 100 && !/[<>&]/.test(config.title) && config.checks.length >= 5 && config.checks.length <= 52 &&
    config.checks.every(({ op, target, expected }: any) => targetPattern.test(target) &&
      (op === 'count' ? Number.isSafeInteger(expected) : op === 'visible' ? typeof expected === 'boolean' :
        op === 'text' ? typeof expected === 'string' && expected.length <= 120 : expected === null)) &&
    config.checks.some(({op}: any)=>op==='click') && config.checks.some(({op}: any)=>op==='focus'),
  'QUALITY_POLICY','Static verification needs approved HTML/CSS paths and a bounded interaction scenario.')
}

export function qualityInput(config: any, root: string, work: Record<string, string>) {
  if (config.version === 1) {
    const input = artifactBytes(root,config.input)
    assert(digest(input) === work[config.input], 'WORKSPACE_EFFECTS','Gate data differs from the verified snapshot.')
    return input
  }
  const parts = Object.entries(config.files).map(([key, file]) => {
    const bytes = artifactBytes(root, String(file))
    assert(digest(bytes) === work[String(file)] && bytes.length <= 48 * 1024,
      'WORKSPACE_EFFECTS', 'A static source differs from the verified snapshot or exceeds 48 KiB.')
    return [key, new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)] as const
  })
  return Buffer.from(JSON.stringify(Object.fromEntries(parts)))
}

export function verifyQualityInput(config: any, input: Buffer, work: Record<string,string>) {
  if (config.version === 3) return input.equals(Buffer.from(JSON.stringify(work)))
  if (config.version === 1) return digest(input) === work[config.input]
  const parts = JSON.parse(input.toString('utf8'))
  return parts && Object.keys(parts).length === 3 && Object.entries(config.files).every(([key,file]) =>
    typeof parts[key] === 'string' && digest(parts[key]) === work[String(file)])
}

function checkedMarkup(markup: string, ids: Set<string>) {
  const stack: string[] = []
  let end = 0
  for (const node of markup.matchAll(/<\/?[a-z][^<>]*>/g)) {
    assert(!markup.slice(end,node.index).includes('<'),'STATIC_SOURCE','Invalid markup or unsupported comment.')
    end = node.index + node[0].length
    const parts = /^<(\/?)([a-z][a-z0-9]*)(.*?)>$/s.exec(node[0])!
    assert(parts && tags.has(parts[2]),'STATIC_SOURCE','Markup contains an unsupported element.')
    const [,close,tag,rest] = parts
    if (close) {
      assert(rest.trim() === '' && stack.pop() === tag,'STATIC_SOURCE','HTML elements must be closed and properly nested.')
      continue
    }
    let pending = rest
    const seen = new Map<string,string>()
    while (pending.trim()) {
      const item = /^\s+([a-z][a-z0-9-]*)(?:\s*=\s*"([^"<>]*)")?(?=\s|$)/.exec(pending)
      assert(item && attributes.test(item[1]) && !seen.has(item[1]),'STATIC_SOURCE','Unsupported, duplicate or unquoted HTML attribute.')
      const [,name,value] = item
      assert(value !== undefined || ['hidden','open','checked'].includes(name),'STATIC_SOURCE','HTML attribute requires a double-quoted value.')
      seen.set(name,value ?? '')
      if (name === 'href') assert(tag === 'a' && /^#[a-z][a-z0-9_-]*$/i.test(value),'STATIC_SOURCE','Links must be local fragments.')
      if (name === 'id') {
        assert(/^[a-z][a-z0-9_-]*$/i.test(value) && !ids.has(value),'STATIC_SOURCE','Markup IDs must be unique safe identifiers.')
        ids.add(value)
      }
      pending = pending.slice(item[0].length)
    }
    if (tag === 'input') assert(['checkbox','radio'].includes(seen.get('type') ?? ''),'STATIC_SOURCE','Only local selection inputs are allowed.')
    if (tag === 'button') assert(['button','reset'].includes(seen.get('type') ?? ''),'STATIC_SOURCE','A button cannot submit data.')
    if (tag === 'input' || tag === 'button' || tag === 'summary' || tag === 'a') {
      assert(seen.get('tabindex') !== '-1','STATIC_SOURCE','Primary controls must remain keyboard reachable.')
    }
    if (!voidTags.has(tag)) stack.push(tag)
  }
  assert(!markup.slice(end).includes('<') && stack.length === 0,'STATIC_SOURCE','HTML is incomplete or contains unsupported markup.')
}

export function compileStaticApplication(config: any, input: {page:string;fragment:string;stylesheet:string}) {
  assert(typeof config?.title === 'string' && config.title.length <= 100 && !/[<>&]/.test(config.title), 'STATIC_SOURCE', 'Invalid static document title.')
  const marker = '<!-- content -->'
  assert(input && [input.page,input.fragment,input.stylesheet].every(value=>typeof value==='string' && value.trim()) &&
    input.page.split(marker).length===2,'STATIC_SOURCE','The page must contain exactly one content marker and all sources must be present.')
  const markup = input.page.replace(marker,()=>input.fragment)
  checkedMarkup(markup,new Set())
  const css = input.stylesheet.replace(/\r\n?/g,'\n')
  assert(!/<|\\|\/\*|\burl\s*\(|@import\b|@font-face\b|\bimage-set\s*\(/i.test(css) &&
    /^[\u0009\u000a\u000d\u0020-\u007e]+$/.test(css),'STATIC_SOURCE','CSS contains an external resource, escape, or unsupported token.')
  const sha = createHash('sha256').update(css).digest('base64')
  const csp = `default-src 'none'; style-src 'sha256-${sha}'; base-uri 'none'; form-action 'none'`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${config.title}</title><style>${css}</style></head><body>${markup}</body></html>`
}

export function qualityBuild(config: any, input: any) {
  return config?.version === 2
    ? { file: 'index.html', html: compileStaticApplication(config,input) }
    : { file: 'faq.html', html: compileQualityPage(input) }
}

export function isStaticSourceError(error: unknown) {
  return error instanceof FactoryError && error.code === 'STATIC_SOURCE'
}

// Only controller-owned fixed strings may cross the quality evidence boundary.
// No raw project markup, exception stack, or arbitrary worker text is included.
export const staticSourceDiagnostics = [
  'Invalid static document title.',
  'Invalid markup or unsupported comment.',
  'Markup contains an unsupported element.',
  'HTML elements must be closed and properly nested.',
  'Unsupported, duplicate or unquoted HTML attribute.',
  'HTML attribute requires a double-quoted value.',
  'Links must be local fragments.',
  'Markup IDs must be unique safe identifiers.',
  'Only local selection inputs are allowed.',
  'A button cannot submit data.',
  'Primary controls must remain keyboard reachable.',
  'HTML is incomplete or contains unsupported markup.',
  'The page must contain exactly one content marker and all sources must be present.',
  'CSS contains an external resource, escape, or unsupported token.'
] as const
export function staticSourceDiagnostic(error: unknown) {
  return isStaticSourceError(error) && staticSourceDiagnostics.includes((error as Error).message as any)
    ? (error as Error).message : undefined
}
