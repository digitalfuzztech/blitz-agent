import {readFileSync,realpathSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import path from 'node:path'
import {browser} from './browser-verifier.ts'

const contentTypes:Record<string,string>={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript',
  '.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg',
  '.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.woff2':'font/woff2','.txt':'text/plain'}
const csp="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; worker-src 'none'; frame-ancestors 'none'"
const assetPath=/^(?:[a-z0-9_][a-z0-9_.-]*\/)*[a-z0-9_][a-z0-9_.-]*$/i

export async function serveBrowserAssets (root:string, approved:Record<string,string>) {
  const files=new Map<string,{bytes:Buffer;type:string}>()
  let total=0
  for(const [name,hash] of Object.entries(approved)) {
    const file=path.join(root,name)
    if(!assetPath.test(name) || !/^[0-9a-f]{64}$/.test(hash) || realpathSync.native(file)!==file)
      throw new Error('browser-assets')
    const bytes=readFileSync(file)
    total+=bytes.length
    if(total>128*1024**2 || files.size>=1000 || createHash('sha256').update(bytes).digest('hex')!==hash)
      throw new Error('browser-assets')
    files.set(name,{bytes,type:contentTypes[path.extname(name).toLowerCase()]??'application/octet-stream'})
  }
  let origin=''
  const server=createServer({requestTimeout:4000,headersTimeout:4000,maxHeaderSize:8192},(req,res)=>{
    const url=URL.parse(req.url??'',origin)
    if(req.method!=='GET' || url?.origin!==origin || url.username || url.password ||
      req.headers.host!==new URL(origin).host || req.headers.upgrade) {
      res.writeHead(403).end()
      return
    }
    const name=url.pathname.slice(1)
    const candidates=name.endsWith('/') || !name?[name+'index.html']:[name,name+'/index.html',name+'.html']
    const file=candidates.map(item=>files.get(item)).find(Boolean)
    if(!file) {
      res.writeHead(name==='favicon.ico'?204:404).end()
      return
    }
    res.writeHead(200,{'Content-Type':file.type,'Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff',
      'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}).end(file.bytes)
  })
  function denyTunnel (_request:unknown, socket:{destroy():void}) {socket.destroy()}
  server.on('connect',denyTunnel)
  server.on('upgrade',denyTunnel)
  await new Promise<void>((resolve,reject)=>{
    server.once('error',()=>reject(new Error('browser-loopback-denied')))
    server.listen(0,'127.0.0.1',()=>resolve())
  })
  const address=server.address()
  if(!address || typeof address==='string' || address.address!=='127.0.0.1') {
    server.close()
    throw new Error('browser-loopback-denied')
  }
  origin='http://127.0.0.1:'+address.port
  return {origin,close:()=>{server.close();server.closeAllConnections()}}
}

export async function verifyPackageBrowser (input:string, edge:string) {
  const spec=JSON.parse(readFileSync(input,'utf8'))
  const site=await serveBrowserAssets(spec.assetRoot,spec.assets)
  try {return await browser({...spec,edge,origin:site.origin},null)}
  finally {site.close()}
}

export async function runPackageBrowser (input:string, edge:string) {
  try {
    const evidence=await verifyPackageBrowser(input,edge)
    const pass=evidence.consoleErrors===0 && evidence.checks.every(item=>item.content && item.interaction && item.accessible && item.layout)
    console.log(JSON.stringify({status:pass?'PASS':'FAIL',reason:pass?'verified':'browser-assertion',...evidence}))
  } catch(error) {
    const known=['browser-start','browser-endpoint','browser-command','browser-timeout','browser-navigation','browser-render','browser-loopback-denied','browser-assets']
    const detail=error instanceof Error && known.includes(error.message)?error.message:'browser-unavailable'
    console.log(JSON.stringify({status:'BLOCKED',reason:'verifier-environment',detail}))
    process.exitCode=2
  }
}
