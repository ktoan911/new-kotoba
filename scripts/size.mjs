// npm run size: gzip size of the JS that dist/index.html loads at start; exits 1 at or above 1 MiB (TK §11).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUDGET_BYTES, entryAssets, formatKB, measure } from './sizeLib.mjs'

const dist = 'dist'
const files = entryAssets(readFileSync(join(dist, 'index.html'), 'utf8'))
if (files.length === 0) {
  console.error('size: dist/index.html loads no module script; run npm run build first')
  process.exit(1)
}

const result = measure(files, (file) => readFileSync(join(dist, file)))
for (const f of result.files) console.log(`${formatKB(f.gzipBytes).padStart(10)}  ${f.file}`)
console.log(`${formatKB(result.totalBytes).padStart(10)}  total gzip (budget < ${formatKB(BUDGET_BYTES)})`)
if (!result.ok) {
  console.error('size: first-load JS is over budget')
  process.exit(1)
}
