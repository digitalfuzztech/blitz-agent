// Reviewed host-side harness. Project input is parsed as data and never imported.
import { readFileSync, writeFileSync } from 'node:fs'
import { checkSchema } from './schema.ts'
import { expectedSchema } from './quality-policy.ts'
import { compileQualityPage } from './quality-page.ts'
import { isStaticSourceError, qualityBuild, staticSourceDiagnostic } from './static-application.ts'
import { browser } from './browser-verifier.ts'

const [kind, encoded] = process.argv.slice(2)
const spec = JSON.parse(encoded)
const input = () => readFileSync(spec.input, 'utf8')
if(kind==='package-browser') {
  const {runPackageBrowser}=await import('./package-browser-worker.ts')
  await runPackageBrowser(spec.input,spec.edge)
} else try {
  let data
  try { data = JSON.parse(input()) } catch { data = null }
  if (spec.expected?.version === 2) {
    const { file,html } = qualityBuild(spec.expected,data)
    if (kind === 'browser') {
      const evidence = await browser(spec,data,html)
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
      const evidence = await browser(spec,data)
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
