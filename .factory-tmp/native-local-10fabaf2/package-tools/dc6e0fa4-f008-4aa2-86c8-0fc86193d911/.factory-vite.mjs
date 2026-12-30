// Runs as a controller-pinned entry inside the same offline native command sandbox.
import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [api, ...args] = process.argv.slice(2)
const root = process.cwd()
const configs = ['vite.config.js','vite.config.mjs','vite.config.cjs','vite.config.ts','vite.config.mts','vite.config.cts']
  .filter(file => existsSync(path.join(root,file)))
const { build } = await import(pathToFileURL(api).href)
if (configs.length > 1) throw new Error('Review one Vite config before building.')
const config = configs[0]
if (config && /\.[cm]?ts$/.test(config)) {
  // Vite 6+ supports its own runner loader without bundling the config first.
  const { version } = await import(pathToFileURL(path.resolve(path.dirname(api),'../../package.json')).href,
    {with:{type:'json'}}).then(module=>module.default)
  if (Number(version.split('.')[0]) < 6) throw new Error('Vite 5 needs a reviewed JavaScript config for this scoped build.')
  await build({root,configLoader:'runner',...(args[1]?{mode:args[2]}:{})})
} else {
  const exported = config ? (await import(pathToFileURL(path.join(root,config)).href)).default : {}
  const mode = args[2] ?? process.env.NODE_ENV ?? 'production'
  process.env.NODE_ENV ??= 'production'
  const resolved = typeof exported==='function'?await exported({command:'build',mode,isSsrBuild:false,isPreview:false}):await exported
  await build({...resolved,root,mode,configFile:false})
}
