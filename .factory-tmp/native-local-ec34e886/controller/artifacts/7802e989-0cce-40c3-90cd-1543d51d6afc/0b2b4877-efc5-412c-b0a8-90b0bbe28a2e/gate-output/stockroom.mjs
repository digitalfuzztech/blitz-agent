import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function run(command, rows) {
  if (command !== 'list' && command !== 'summary') {
    throw new Error('Usage: stockroom list|summary')
  }
  const stocked = rows.filter(({ units }) => units > 0)
  if (command === 'list') return stocked
  return {
    productsInStock: stocked.length,
    totalUnits: stocked.reduce((total, { units }) => total + units, 0)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const inventory = JSON.parse(readFileSync(0, 'utf8'))
    process.stdout.write(JSON.stringify(run(process.argv[2], inventory)) + '\n')
  } catch (error) {
    process.stderr.write(String(error.message) + '\n')
    process.exitCode = 1
  }
}
