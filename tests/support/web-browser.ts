// Non-model desktop acceptance. The backend subprocess independently installs
// the no-Codex guard before importing the disposable factory.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { canonical } from '../../src/contract.ts'

assert.equal(process.platform,'win32')
const edge=canonical('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe')
const source=fileURLToPath(new URL('../../',import.meta.url))
const dist=path.join(source,'web','dist')
const base=canonical(mkdtempSync(path.join(canonical(tmpdir()),'blitz-web-')))
const root=path.join(base,'factory')
mkdirSync(path.join(root,'tests','support'),{recursive:true})
cpSync(path.join(source,'src'),path.join(root,'src'),{recursive:true})
copyFileSync(path.join(source,'package.json'),path.join(root,'package.json'))
for(const file of ['no-codex.mjs','web-scenario.ts'])copyFileSync(path.join(source,'tests','support',file),path.join(root,'tests','support',file))
const backend=spawn(process.execPath,['--import','./tests/support/no-codex.mjs','tests/support/web-scenario.ts','browser',dist],
  {cwd:root,windowsHide:true,stdio:['pipe','pipe','inherit']})
const backendExit=once(backend,'exit')
const lines=createInterface({input:backend.stdout})
let browser:ReturnType<typeof spawn>|undefined
let socket:WebSocket|undefined
try {
  const [record]=await Promise.race([once(lines,'line'),backendExit.then(()=>{throw Error('Disposable browser backend exited before startup.')}),
    delay(35000,undefined,{ref:false}).then(()=>{throw Error('Disposable browser backend startup timed out.')})])
  const {url,chosenFolder}=JSON.parse(record)
  const site=new URL(url)
  assert.match(site.origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const profile=path.join(base,'edge-profile')
  mkdirSync(profile)
  browser=spawn(edge,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
    '--disable-background-networking','--disable-component-update','--disable-extensions','--disable-sync',
    '--disable-quic','--proxy-server='+site.origin,'--proxy-bypass-list=<-loopback>;'+site.host,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
    '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],
  {windowsHide:true,stdio:'ignore'})
  const portFile=path.join(profile,'DevToolsActivePort')
  let port=''
  for(let i=0;i<100&&!port;i++){
    try {port=readFileSync(portFile,'utf8').trim().split(/\r?\n/)[0]} catch {await delay(100)}
  }
  assert.match(port,/^\d{1,5}$/)
  const version=await fetch('http://127.0.0.1:'+port+'/json/version',{signal:AbortSignal.timeout(3000)}).then(r=>r.json())
  const targets=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(3000)}).then(r=>r.json())
  const endpoint=new URL(targets.find((target:any)=>target.type==='page'&&target.url==='about:blank').webSocketDebuggerUrl)
  assert.equal(endpoint.origin,'ws://127.0.0.1:'+port)
  assert.match(endpoint.pathname,/^\/devtools\/page\/[a-f0-9]+$/i)
  const ws=socket=new WebSocket(endpoint)
  await Promise.race([once(ws,'open'),delay(4000,undefined,{ref:false}).then(()=>{throw Error('DevTools connection timed out.')})])
  const pending=new Map<number,(packet:any)=>void>()
  const faults:string[]=[]
  let sequence=0
  ws.addEventListener('message',event=>{
    const packet=JSON.parse(String(event.data))
    if(packet.method==='Runtime.exceptionThrown') faults.push(packet.params.exceptionDetails.exception?.description??'Runtime exception')
    if(packet.method==='Runtime.consoleAPICalled'&&packet.params.type==='error')faults.push('Console error')
    pending.get(packet.id)?.(packet)
  })
  async function cdp(method:string,params:object={}) {
    const id=++sequence
    return new Promise<any>((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('DevTools timed out: '+method))},5000)
      pending.set(id,packet=>{
        clearTimeout(timer);pending.delete(id)
        if(packet.error)reject(Error(method+': '+packet.error.message));else resolve(packet.result)
      })
      ws.send(JSON.stringify({id,method,params}))
    })
  }
  const evaluate=async(expression:string)=>{
    const result=await cdp('Runtime.evaluate',{expression,returnByValue:true})
    assert(!result.exceptionDetails,result.exceptionDetails?.text)
    return result.result.value
  }
  async function until(expression:string) {
    for(let i=0;i<75;i++){
      if(await evaluate(expression))return
      await delay(120)
    }
    throw Error('Browser assertion did not become true: '+expression)
  }
  const has=(text:string)=>'document.body.innerText.includes('+JSON.stringify(text)+')'
  const click=(text:string)=>evaluate(`Array.from(document.querySelectorAll('button')).find(button=>button.textContent.trim()===${JSON.stringify(text)})?.click()`)
  const press=(label:string)=>evaluate(`document.querySelector('[aria-label="'+${JSON.stringify(label)}+'"]')?.click()`)
  const fill=(selector:string,value:string,type='HTMLInputElement')=>evaluate(`{
    const field=document.querySelector(${JSON.stringify(selector)});
    Object.getOwnPropertyDescriptor(${type}.prototype,'value').set.call(field,${JSON.stringify(value)});
    field.dispatchEvent(new Event('input',{bubbles:true}));
    field.dispatchEvent(new Event('change',{bubbles:true}));
  }`)
  await cdp('Runtime.enable')
  await cdp('Page.enable')
  async function size(width:number,height:number) {
    await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false})
  }
  await size(1440,900)
  await cdp('Page.navigate',{url})
  await until(has('Warehouse-app')+' || '+has('warehouse-app'))
  await until(has('Studio design')+' || '+has('Inventory improvements'))
  if(!await evaluate(has('Inventory improvements'))) {
    await evaluate("Array.from(document.querySelectorAll('nav[aria-label=Projects] button')).find(b=>b.textContent.includes('warehouse-app')).click()")
    await until(has('Inventory improvements'))
  }
  await until(has('Show a catalogue'))
  await press('Toggle task inspector')
  await until(has('Task inspector'))
  await evaluate("document.querySelector('.task-row').click()")
  await until(has('Run queued task'))
  assert(await evaluate('document.documentElement.scrollWidth===innerWidth'))
  assert(await evaluate("document.querySelector('textarea[aria-label=\"Development requirement\"]').getBoundingClientRect().width>210"))
  const shots=[]
  async function capture(name:string) {
    const output=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})
    const filename=path.join(base,name+'.png')
    writeFileSync(filename,Buffer.from(output.data,'base64'))
    shots.push(filename)
    const layout=await evaluate(`({width:innerWidth, scroll:document.documentElement.scrollWidth,
      overflow:[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth).slice(0,8)
      .map(el=>[el.tagName,typeof el.className==='string'?el.className:'',el.getBoundingClientRect().right])})`)
    assert(layout.scroll<=layout.width, name+' layout '+JSON.stringify(layout)+' '+filename)
  }
  await capture('desktop-1440x900')
  await press('Close inspector')
  await press('New conversation')
  await until("Boolean(document.querySelector('dialog[open] input'))")
  await fill('dialog input','Browser requirements')
  await click('Save conversation')
  await until(has('Browser requirements')+' && '+has('What are we building?'))
  await cdp('Page.reload')
  await until(has('Browser requirements')+' && '+has('What are we building?'))
  await size(768,1024)
  await press('Toggle task inspector')
  await until(has('Task inspector'))
  await capture('tablet-768x1024')
  await press('Close inspector')
  await size(390,844)
  await cdp('Page.reload')
  await until(has('Browser requirements')+' && '+has('What are we building?'))
  assert(await evaluate("getComputedStyle(document.querySelector('.sidebar')).display==='none'"))
  assert(await evaluate("document.querySelector('.composer').getBoundingClientRect().width>320"))
  await capture('mobile-390x844')
  await press('Toggle navigation')
  await until(has('Inventory improvements'))
  await evaluate("Array.from(document.querySelectorAll('nav[aria-label=Projects] button')).find(b=>b.textContent.includes('studio-app')).click()")
  await until(has('Studio design')+' && !'+has('Show a catalogue'))
  await press('Account settings')
  await until(has('Account allowance')+' && '+has('Unavailable'))
  await press('Close dialog')
  await size(1440,900)
  await press('Toggle navigation')
  await press('Add project')
  await until("Boolean(document.querySelector('dialog[open] input[placeholder]'))")
  await fill('dialog input[placeholder]',chosenFolder)
  await fill('dialog select','node','HTMLSelectElement')
  await click('Inspect & review')
  await until(has('Approve project onboarding'))
  await click('Approve & register')
  await until(has('browser-app')+' && '+has('Start a conversation'))
  await click('New conversation +')
  await until("Boolean(document.querySelector('dialog[open] input'))")
  await fill('dialog input','Browser onboarding')
  await click('Save conversation')
  await until("Boolean(document.querySelector('textarea[aria-label=\"Development requirement\"]'))")
  await fill('textarea[aria-label="Development requirement"]','Keep the existing test green and add a keyboard-accessible catalog.','HTMLTextAreaElement')
  await click('Review request ↑')
  await until(has('Approve execution scope'))
  await click('Approve & queue')
  await until(has('Keep the existing test green and add a keyboard-accessible catalog.')+' && '+has('Run queued task'))
  assert.deepEqual(faults,[])
  console.log(JSON.stringify({browser:version.Browser,viewports:[[1440,900],[768,1024],[390,844]],consoleErrors:faults.length,screenshots:shots},null,2))
  await cdp('Browser.close').catch(()=>{})
} finally {
  socket?.close()
  if(browser && browser.exitCode===null) {
    const killed=await Promise.race([once(browser,'exit').then(()=>false),delay(2000).then(()=>true)])
    if(killed) browser.kill()
  }
  backend.stdin.end('stop\n')
  await Promise.race([backendExit,delay(4000,undefined,{ref:false}).then(()=>backend.kill())])
  lines.close()
}
