// Reviewed host-side harness. Project input is parsed as data and never imported.
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { checkSchema } from './schema.ts'
import { expectedSchema } from './quality-policy.ts'
import { compileQualityPage } from './quality-page.ts'
import { isStaticSourceError, qualityBuild, staticSourceDiagnostic } from './static-application.ts'

const [kind, encoded] = process.argv.slice(2)
const spec = JSON.parse(encoded)
const input = () => readFileSync(spec.input, 'utf8')
const viewportList: { width: number; height: number }[] = spec.viewports

async function browser(data: typeof spec.expected, staticHtml?: string) {
  const profile = path.resolve('browser-profile')
  mkdirSync(profile)
  const child = spawn(spec.edge, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-extensions', '--disable-sync',
    '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], {
    stdio: 'ignore', windowsHide: true
  })
  let socket: WebSocket | undefined
  let exited = false
  child.once('exit', () => { exited = true })
  child.on('error', () => { exited = true })
  try {
    let address = ''
    for (let attempt = 0; attempt < 100 && !address && !exited; attempt++) {
      try { address = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').trim().split(/\r?\n/)[0] }
      catch { await delay(100) }
    }
    if (!/^[0-9]{1,5}$/.test(address)) throw new Error('browser-start')
    const list = await fetch(`http://127.0.0.1:${address}/json/list`, { signal: AbortSignal.timeout(3000) }).then(r => r.json())
    const target = list.find((item: any) => item.type === 'page' && item.url === 'about:blank')
    const endpoint = new URL(target.webSocketDebuggerUrl)
    if (endpoint.protocol !== 'ws:' || endpoint.hostname !== '127.0.0.1' || endpoint.port !== address ||
        !/^\/devtools\/page\/[a-z0-9]+$/i.test(endpoint.pathname)) throw new Error('browser-endpoint')
    const ws = socket = new WebSocket(endpoint)
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve(), { once: true })
      ws.addEventListener('error', reject, { once: true })
    })
    let serial = 0
    const pending = new Map<number, (message: any) => void>()
    let consoleErrors = 0
    let blockedRequests = 0
    ws.addEventListener('message', ({ data }) => {
      const message = JSON.parse(String(data))
      if (message.method === 'Runtime.exceptionThrown' ||
          message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') consoleErrors++
      if (message.method === 'Fetch.requestPaused') {
        blockedRequests++
        ws.send(JSON.stringify({ id: ++serial, method: 'Fetch.failRequest',
          params: { requestId: message.params.requestId, errorReason: 'BlockedByClient' } }))
      }
      pending.get(message.id)?.(message)
      pending.delete(message.id)
    })
    function call(method: string, params: object = {}): Promise<any> {
      const id = ++serial
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('browser-timeout')) }, 4000)
        pending.set(id, message => { clearTimeout(timer); if (message.error) reject(new Error('browser-command')); else resolve(message.result) })
        ws.send(JSON.stringify({ id, method, params }))
      })
    }
    async function evaluate(expression: string) {
      const result = await call('Runtime.evaluate', { expression, returnByValue: true })
      if (result.exceptionDetails) throw new Error('browser-evaluate')
      return result.result.value
    }
    await call('Runtime.enable')
    await call('Page.enable')
    await call('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
    const frame = (await call('Page.getFrameTree')).frameTree.frame.id
    const identity = await call('Browser.getVersion')
    const checks = []
    async function keyboard(key: 'Tab' | ' ') {
      const params = { key, code:key === 'Tab' ? 'Tab' : 'Space', windowsVirtualKeyCode:key === 'Tab' ? 9 : 32 }
      await call('Input.dispatchKeyEvent',{...params,type:'keyDown'})
      await call('Input.dispatchKeyEvent',{...params,type:'keyUp'})
    }
    async function click(x: number, y: number) {
      for (const type of ['mousePressed','mouseReleased']) {
        await call('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1})
      }
    }
    async function runStaticChecks() {
      const results: {op:string;target:string;passed:boolean}[] = []
      for (const step of spec.expected.checks) {
        if (step.op === 'tab' || step.op === 'space') {
          await keyboard(step.op === 'tab' ? 'Tab' : ' ')
          continue
        }
        const target = JSON.stringify(step.target)
        const inspect = await evaluate(`(() => {
          const nodes = Array.from(document.querySelectorAll(${target}));
          const shown = x => x.checkVisibility({opacityProperty:true,visibilityProperty:true}) && x.getBoundingClientRect().height > 0
            && !x.closest('details:not([open]) :not(summary)');
          const primary = nodes[0];
          if (!primary) return {count:0,visible:false};
          if (${step.op === 'click'}) primary.scrollIntoView({block:'center',inline:'nearest'});
          const r = primary.getBoundingClientRect();
          const style = getComputedStyle(primary);
          return {count:nodes.filter(shown).length,visible:shown(primary),text:primary.innerText,
            focus:document.activeElement===primary && (style.outlineStyle !== 'none' || style.boxShadow !== 'none'),
            point:{x:r.left+r.width/2,y:r.top+r.height/2},w:innerWidth,h:innerHeight};
        })()`)
        if (step.op === 'click') {
          const p = inspect.point
          const usable = inspect.visible && p && p.x >= 0 && p.x < inspect.w && p.y >= 0 && p.y < inspect.h
          results.push({op:step.op,target:step.target,passed:!!usable})
          if (usable) await click(p.x,p.y)
        } else {
          const passed = step.op === 'focus' ? inspect.focus === true : step.op === 'text' ?
            inspect.visible && String(inspect.text).includes(step.expected) : inspect[step.op] === step.expected
          results.push({op:step.op,target:step.target,passed})
        }
      }
      return results
    }
    for (const [index, viewport] of viewportList.entries()) {
      await call('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 1, mobile: false })
      if (staticHtml !== undefined) {
        await call('Page.navigate',{url:'about:blank'})
        const staticFrame = (await call('Page.getFrameTree')).frameTree.frame.id
        await call('Page.setDocumentContent',{frameId:staticFrame,html:staticHtml})
        const assertions = await runStaticChecks()
        const interaction = assertions.every(check=>check.passed)
        const noOverflow = `innerWidth === ${viewport.width} && document.documentElement.scrollWidth <= innerWidth`
        const interactionLayout = await evaluate(noOverflow)
        await call('Page.setDocumentContent',{frameId:staticFrame,html:staticHtml})
        await evaluate('window.scrollTo(0, 0)')
        const layout = interactionLayout && await evaluate(noOverflow)
        const accessible = await evaluate(`document.documentElement.lang === 'en' && !!document.querySelector('h1')?.textContent.trim() &&
          Array.from(document.querySelectorAll('input')).every(x => x.labels.length || x.getAttribute('aria-label'))`)
        const image = await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})
        const screenshot = `viewport-${index+1}.png`
        writeFileSync(screenshot,Buffer.from(image.data,'base64'),{flag:'wx'})
        checks.push({...viewport,screenshot,content:interaction,interaction,accessible,layout,assertions})
        continue
      }
      await call('Page.setDocumentContent', { frameId: frame, html: compileQualityPage(data) })
      const initial = await evaluate(`(() => {
        const h = document.querySelector('h1'), b = document.querySelector('button'), d = document.querySelector('#details');
        b.addEventListener('click', () => { d.hidden = !d.hidden; b.setAttribute('aria-expanded', String(!d.hidden)) });
        const r = b.getBoundingClientRect();
        return {heading:h.textContent, action:b.textContent, hidden:d.hidden, expanded:b.getAttribute('aria-expanded'),
          controls:b.getAttribute('aria-controls'), width:innerWidth, overflow:document.documentElement.scrollWidth > innerWidth,
          x:r.x+r.width/2, y:r.y+r.height/2};
      })()`)
      for (const type of ['mousePressed', 'mouseReleased']) {
        await call('Input.dispatchMouseEvent', { type, x: initial.x, y: initial.y, button: 'left', clickCount: 1 })
      }
      const after = await evaluate(`(() => {
        const b = document.querySelector('button'), d = document.querySelector('#details');
        return {details:d.textContent, hidden:d.hidden, expanded:b.getAttribute('aria-expanded'),
          overflow:document.documentElement.scrollWidth > innerWidth};
      })()`)
      const image = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      const screenshot = `viewport-${index + 1}.png`
      writeFileSync(screenshot, Buffer.from(image.data, 'base64'), { flag: 'wx' })
      checks.push({ ...viewport, screenshot, content: initial.heading === spec.expected.heading &&
        initial.action === spec.expected.action && after.details === spec.expected.details,
      interaction: initial.hidden && !after.hidden && after.expanded === 'true',
      accessible: initial.controls === 'details' && initial.expanded === 'false' && !!initial.action.trim(),
      layout: initial.width === viewport.width && !initial.overflow && !after.overflow })
    }
    return { browser: identity.product, checks, consoleErrors: consoleErrors + (staticHtml === undefined ? 0 : blockedRequests) }
  } finally {
    socket?.close()
    child.kill()
  }
}

try {
  let data
  try { data = JSON.parse(input()) } catch { data = null }
  if (spec.expected?.version === 2) {
    const { file,html } = qualityBuild(spec.expected,data)
    if (kind === 'browser') {
      const evidence = await browser(data,html)
      const pass = evidence.consoleErrors === 0 && evidence.checks.every(item=>item.content && item.interaction && item.accessible && item.layout)
      console.log(JSON.stringify({status:pass?'PASS':'FAIL',reason:pass?'verified':'browser-assertion',...evidence}))
    } else {
      if (kind === 'build') writeFileSync(file,html,{flag:'wx'})
      console.log(JSON.stringify({status:'PASS',reason:'verified'}))
    }
  } else {
    const valid = !checkSchema(data, expectedSchema).length && Object.values(data).every(value =>
      typeof value === 'string' && value.length <= 140)
    const values = valid && Object.entries(spec.expected).every(([key, value]) => data[key] === value)
    if (!valid || (kind === 'test' && !values)) {
      console.log(JSON.stringify({ status: 'FAIL', reason: valid ? 'acceptance-values' : 'data-schema' }))
    } else if (kind === 'browser') {
      const evidence = await browser(data)
      const pass = evidence.consoleErrors === 0 && evidence.checks.every(item =>
        item.content && item.interaction && item.accessible && item.layout)
      console.log(JSON.stringify({ status: pass ? 'PASS' : 'FAIL', reason: pass ? 'verified' : 'browser-assertion', ...evidence }))
    } else if (kind === 'build' || kind === 'test') {
      if (kind === 'build') writeFileSync('faq.html', compileQualityPage(data), { flag: 'wx' })
      console.log(JSON.stringify({ status: 'PASS', reason: 'verified' }))
    } else throw new Error('invalid-kind')
  }
} catch (error) {
  if (isStaticSourceError(error)) console.log(JSON.stringify({status:'FAIL',reason:'static-source', diagnostic:staticSourceDiagnostic(error)}))
  else {
    console.log(JSON.stringify({ status: 'BLOCKED', reason: 'verifier-environment' }))
    process.exitCode = 2
  }
}
