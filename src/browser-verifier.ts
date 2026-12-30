import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { compileQualityPage } from './quality-page.ts'

export async function browser(spec: any, data: any, staticHtml?: string) {
  const viewportList: { width:number; height:number }[] = spec.viewports
  const origin: string | undefined = spec.origin
  const profile = path.resolve('browser-profile')
  mkdirSync(profile)
  const child = spawn(spec.edge, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-extensions', '--disable-sync',
    ...(origin?['--proxy-server='+origin,'--proxy-bypass-list=<-loopback>;'+new URL(origin).host,'--disable-quic',
      '--force-webrtc-ip-handling-policy=disable_non_proxied_udp']:['--no-proxy-server']),
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], {
    stdio: ['ignore','ignore',origin?'pipe':'ignore'], windowsHide: true
  })
  let startupDiagnostic=''
  child.stderr?.on('data',(bytes:Buffer)=>{
    if(startupDiagnostic.length<2048) startupDiagnostic+=bytes.toString('utf8').slice(0,2048-startupDiagnostic.length)
  })
  const startupSummary=()=>[
    /DevTools listening/i.test(startupDiagnostic)?'devtools-listening':'',
    /crash server failed to launch/i.test(startupDiagnostic)?'crash-reporter-unavailable':'',
    /requires a non-default data directory/i.test(startupDiagnostic)?'profile-rejected':''
  ].filter(Boolean).join(', ')
  let socket: WebSocket | undefined
  let exited = false
  let exitLabel='timeout'
  child.once('exit', (code,signal) => { exited = true; exitLabel=String(code??signal) })
  child.on('error', (error:NodeJS.ErrnoException) => { exited = true; exitLabel=error.code??'unknown' })
  try {
    let address = ''
    let browserPath = ''
    for (let attempt = 0; attempt < 100 && !address && !exited; attempt++) {
      try { [address,browserPath] = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').trim().split(/\r?\n/) }
      catch {
        // Some Edge launches publish the endpoint on the supervised child pipe only.
        const endpoint=origin && /DevTools listening on ws:\/\/127\.0\.0\.1:(\d{1,5})(\/devtools\/browser\/[0-9a-f-]{36})/i.exec(startupDiagnostic)
        if(endpoint) [,address,browserPath]=endpoint
        else await delay(100)
      }
    }
    if (!/^[0-9]{1,5}$/.test(address)) {
      if(origin) console.error('Browser startup '+exitLabel+' '+startupSummary())
      throw new Error('browser-start')
    }
    if(origin) {
      const version=await fetch(`http://127.0.0.1:${address}/json/version`,{signal:AbortSignal.timeout(3000)}).then(response=>response.json())
      if(!/^\/devtools\/browser\/[0-9a-f-]{36}$/i.test(browserPath) ||
        version.webSocketDebuggerUrl!==`ws://127.0.0.1:${address}${browserPath}`) throw new Error('browser-endpoint')
    }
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
        const {request,requestId}=message.params
        if (origin && URL.parse(request.url)?.origin===origin && request.method==='GET') {
          ws.send(JSON.stringify({id:++serial,method:'Fetch.continueRequest',params:{requestId}}))
          return
        }
        blockedRequests++
        ws.send(JSON.stringify({id:++serial,method:'Fetch.failRequest',params:{requestId,errorReason:'BlockedByClient'}}))
      }
      pending.get(message.id)?.(message)
      pending.delete(message.id)
    })
    function call(method: string, params: object = {}): Promise<any> {
      const id = ++serial
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          if(origin) console.error('Browser command timed out: '+method+' '+startupSummary())
          reject(new Error('browser-timeout'))
        }, 4000)
        pending.set(id, message => { clearTimeout(timer); if (message.error) reject(new Error('browser-command')); else resolve(message.result) })
        ws.send(JSON.stringify({ id, method, params }))
      })
    }
    async function evaluate(expression: string) {
      const result = await call('Runtime.evaluate', { expression, returnByValue: true })
      if (result.exceptionDetails) throw new Error('browser-evaluate')
      return result.result.value
    }
    const identity = await call('Browser.getVersion')
    // Create a committed blank document before asking the page renderer for a context.
    if(origin) {
      const blank=await call('Page.navigate',{url:'about:blank'})
      if(blank.errorText) throw new Error('browser-navigation')
    }
    await call('Runtime.enable')
    await call('Page.enable')
    if(origin) await call('Network.setBypassServiceWorker',{bypass:true})
    await call('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
    const frame = (await call('Page.getFrameTree')).frameTree.frame.id
    const checks = []
    const readyTarget=origin?spec.expected.checks.find((step:any)=>step.op==='text'||step.op==='visible'&&step.expected===true||
      step.op==='count'&&step.expected>0)?.target:undefined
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
      if (staticHtml !== undefined || origin) {
        const render=async()=>{
          if(!origin) {
            await call('Page.navigate',{url:'about:blank'})
            const staticFrame=(await call('Page.getFrameTree')).frameTree.frame.id
            await call('Page.setDocumentContent',{frameId:staticFrame,html:staticHtml})
            return
          }
          const navigation=await call('Page.navigate',{url:origin+spec.route})
          if(navigation.errorText) {
            const code=/^net::ERR_[A-Z_]+$/.test(navigation.errorText)?navigation.errorText:'navigation-error'
            console.error('Browser navigation: '+code)
            throw new Error('browser-navigation')
          }
          for(let attempt=0;attempt<60;attempt++) {
            try {
              if(await evaluate(`location.origin===${JSON.stringify(origin)} && document.readyState==='complete' &&
                ${readyTarget?`!!document.querySelector(${JSON.stringify(readyTarget)})`:'true'}`)) return
            } catch { /* Wait for the previous page's context to detach. */ }
            await delay(75)
          }
          throw new Error('browser-render')
        }
        await render()
        const assertions = await runStaticChecks()
        const interaction = assertions.every(check=>check.passed)
        const noOverflow = `innerWidth === ${viewport.width} && document.documentElement.scrollWidth <= innerWidth`
        const interactionLayout = await evaluate(noOverflow)
        if(origin) await call('Page.navigate',{url:'about:blank'})
        await render()
        await evaluate('window.scrollTo(0, 0)')
        const layout = interactionLayout && await evaluate(noOverflow)
        const accessible = await evaluate(`${origin?"!!document.documentElement.lang.trim()":
          "document.documentElement.lang === 'en' && !!document.querySelector('h1')?.textContent.trim()"} &&
          Array.from(document.querySelectorAll('input')).every(x => x.labels.length || x.getAttribute('aria-label'))`)
        const image = await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})
        const screenshot = `viewport-${index+1}.png`
        writeFileSync(path.join(spec.output??'.',screenshot),Buffer.from(image.data,'base64'),{flag:'wx'})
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
    return { browser: identity.product, checks, consoleErrors: consoleErrors + (staticHtml === undefined && !origin ? 0 : blockedRequests) }
  } finally {
    socket?.close()
    child.kill()
  }
}

