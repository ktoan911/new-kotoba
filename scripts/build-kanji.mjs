// Builds public/data/kanji.json from KANJIDIC2 (EDRDG, CC BY-SA 4.0). Spec §5.5. Run by hand, needs network:
//   bin/n node scripts/build-kanji.mjs                    # downloads kanjidic2.xml.gz
//   bin/n node scripts/build-kanji.mjs path/to/kanjidic2.xml[.gz]
// Output: { "学": [["học"], ["ガク"], ["まな.ぶ"], ["study", …], 8], … }, one entry per line.
// Exits 1 if fewer than MIN_JOYO_WITH_HANVIET jōyō kanji (grades 1–8) end up with a Hán Việt reading.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const SOURCES = ['http://www.edrdg.org/kanjidic/kanjidic2.xml.gz', 'https://www.edrdg.org/kanjidic/kanjidic2.xml.gz']
const OVERRIDES_PATH = 'scripts/hanviet-overrides.json'
const OUT_PATH = 'public/data/kanji.json'
const MAX_HANVIET = 3
const MAX_OVERRIDES = 50
const MIN_JOYO_WITH_HANVIET = 2100

function fail(message) {
  console.error(`build-kanji: ${message}`)
  process.exit(1)
}

async function loadXml(localPath) {
  if (localPath) {
    const bytes = readFileSync(localPath)
    return (localPath.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('utf8')
  }
  for (const url of SOURCES) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      console.log(`downloaded ${url}`)
      return gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8')
    } catch (err) {
      console.error(`build-kanji: ${url}: ${err.message}`)
    }
  }
  fail('could not download KANJIDIC2; pass a local kanjidic2.xml(.gz) path instead')
}

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()]
  })
}

function all(block, re) {
  return [...block.matchAll(re)].map((m) => decodeEntities(m[1]).trim())
}

function unique(list) {
  return [...new Set(list)]
}

/** One `<character>` block → { char, grade, jis208, entry } where entry = [hanViet, on, kun, meanings, strokes]. */
function parseCharacter(block) {
  const char = block.match(/<literal>([^<]+)<\/literal>/)?.[1]
  if (!char) return undefined
  const grade = Number(block.match(/<grade>(\d+)<\/grade>/)?.[1] ?? 0)
  const strokes = Number(block.match(/<stroke_count>(\d+)<\/stroke_count>/)?.[1] ?? 0)
  const reading = (type) => all(block, new RegExp(`<reading r_type="${type}"[^>]*>([^<]*)</reading>`, 'g'))
  // NFC: some KANJIDIC2 readings use combining marks ("ho\u0323c" → "học").
  const hanViet = unique(reading('vietnam').map((r) => r.normalize('NFC').toLowerCase())).slice(0, MAX_HANVIET)
  // English meanings carry no m_lang attribute.
  const meanings = all(block, /<meaning>([^<]*)<\/meaning>/g)
  return {
    char,
    grade,
    jis208: /<cp_value cp_type="jis208">/.test(block),
    entry: [hanViet, unique(reading('ja_on')), unique(reading('ja_kun')), meanings, strokes],
  }
}

function loadOverrides() {
  const overrides = JSON.parse(readFileSync(OVERRIDES_PATH, 'utf8'))
  const chars = Object.keys(overrides)
  if (chars.length > MAX_OVERRIDES) fail(`${OVERRIDES_PATH} has ${chars.length} entries (max ${MAX_OVERRIDES})`)
  for (const [char, list] of Object.entries(overrides)) {
    const ok = Array.isArray(list) && list.length > 0 && list.every((r) => typeof r === 'string' && r && r === r.normalize('NFC').toLowerCase().trim())
    if (!ok) fail(`${OVERRIDES_PATH}: ${char} must map to a non-empty list of lowercase readings`)
  }
  return overrides
}

const isJoyo = (grade) => grade >= 1 && grade <= 8

const xml = await loadXml(process.argv[2])
const overrides = loadOverrides()
const dict = new Map()
const joyo = new Set()
let joyoWithSourceReading = 0
for (const block of xml.split('<character>').slice(1)) {
  const c = parseCharacter(block)
  // Every JIS X 0208 kanji, plus the jōyō kanji outside it (𠮟, 剝, 塡, 頰).
  if (!c || !(c.jis208 || isJoyo(c.grade))) continue
  dict.set(c.char, c.entry)
  if (isJoyo(c.grade)) {
    joyo.add(c.char)
    if (c.entry[0].length > 0) joyoWithSourceReading++
  }
}
if (dict.size === 0) fail('no <character> parsed; is this KANJIDIC2?')

for (const [char, hanViet] of Object.entries(overrides)) {
  const entry = dict.get(char)
  if (!entry) fail(`${OVERRIDES_PATH}: ${char} is not in the output`)
  entry[0] = hanViet
}

const joyoWithHanViet = [...joyo].filter((char) => dict.get(char)[0].length > 0)
const missing = [...joyo].filter((char) => dict.get(char)[0].length === 0)
const withHanViet = [...dict.values()].filter((e) => e[0].length > 0).length
console.log(`entries: ${dict.size} (${withHanViet} with Hán Việt)`)
console.log(`jōyō (grades 1–8): ${joyo.size}; with Hán Việt in KANJIDIC2: ${joyoWithSourceReading}; after overrides: ${joyoWithHanViet.length}`)
if (missing.length > 0) console.log(`jōyō without Hán Việt: ${missing.join(' ')}`)
console.log(`overrides: ${Object.keys(overrides).length}`)
if (joyoWithHanViet.length < MIN_JOYO_WITH_HANVIET) {
  fail(`only ${joyoWithHanViet.length} jōyō kanji have a Hán Việt reading (need ${MIN_JOYO_WITH_HANVIET})`)
}

// Compact JSON, one entry per line so a rebuild diffs readably.
const lines = [...dict].map(([char, entry]) => `${JSON.stringify(char)}:${JSON.stringify(entry)}`)
writeFileSync(OUT_PATH, `{\n${lines.join(',\n')}\n}\n`)
console.log(`wrote ${OUT_PATH}`)
