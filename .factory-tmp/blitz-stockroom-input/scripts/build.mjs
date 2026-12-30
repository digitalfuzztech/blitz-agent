import { copyFileSync } from 'node:fs'
import path from 'node:path'

if (!process.env.FACTORY_GATE_OUTPUT) throw new Error('Use the approved build gate.')
copyFileSync(new URL('../src/stockroom.js', import.meta.url),
  path.join(process.env.FACTORY_GATE_OUTPUT, 'stockroom.mjs'))
