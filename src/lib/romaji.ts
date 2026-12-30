import { toHiragana } from '../ai/wordUse'

/** Romaji to hiragana, for a learner typing an answer without a Japanese keyboard (Hepburn and kunrei). */

const ROWS: Record<string, string> = {
  '': 'あいうえお', k: 'かきくけこ', s: 'さしすせそ', t: 'たちつてと', n: 'なにぬねの', h: 'はひふへほ', m: 'まみむめも',
  r: 'らりるれろ', g: 'がぎぐげご', z: 'ざじずぜぞ', d: 'だぢづでど', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ',
}
const TABLE = new Map<string, string>()
for (const [c, row] of Object.entries(ROWS)) [...'aiueo'].forEach((v, i) => TABLE.set(c + v, row[i]))
/** Consonant + y: き + ゃ. */
for (const [c, i] of Object.entries({ k: 'き', s: 'し', t: 'ち', n: 'に', h: 'ひ', m: 'み', r: 'り', g: 'ぎ', z: 'じ', b: 'び', p: 'ぴ' })) {
  for (const [v, y] of [['a', 'ゃ'], ['u', 'ゅ'], ['o', 'ょ']]) TABLE.set(`${c}y${v}`, i + y)
}
for (const [c, i] of [['sh', 'し'], ['ch', 'ち'], ['j', 'じ'], ['jy', 'じ']]) {
  for (const [v, y] of [['a', 'ゃ'], ['u', 'ゅ'], ['o', 'ょ'], ['e', 'ぇ']]) TABLE.set(c + v, i + y)
}
for (const [k, v] of Object.entries({
  shi: 'し', chi: 'ち', tsu: 'つ', fu: 'ふ', ji: 'じ', ya: 'や', yu: 'ゆ', yo: 'よ', wa: 'わ', wo: 'を',
  fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ', ti: 'ち', thi: 'てぃ', dhi: 'でぃ', va: 'ゔぁ', vi: 'ゔぃ', vu: 'ゔ', ve: 'ゔぇ', vo: 'ゔぉ',
  '-': 'ー',
})) TABLE.set(k, v)

/** Latin letters become hiragana ("gakkou" → がっこう); anything else stays. */
export function romajiToHiragana(text: string): string {
  const s = text.toLowerCase()
  let out = ''
  for (let i = 0; i < s.length; ) {
    const c = s[i]
    if (c === 'n' && !/[aiueoy]/.test(s[i + 1] ?? '')) {
      out += 'ん'
      i += s[i + 1] === "'" ? 2 : 1
      continue
    }
    // A doubled consonant ("kk", "tch") is a small っ.
    if (/[a-z]/.test(c) && !/[aiueon]/.test(c) && (s[i + 1] === c || (c === 't' && s[i + 1] === 'c'))) {
      out += 'っ'
      i++
      continue
    }
    const len = [3, 2, 1].find((n) => i + n <= s.length && TABLE.has(s.slice(i, i + n)))
    out += len ? TABLE.get(s.slice(i, i + len))! : c
    i += len ?? 1
  }
  // "honn", "onnna" as typed on an IME.
  return out.replace(/んん+/g, 'ん')
}

const VOWEL: [RegExp, string][] = [
  [/[あかさたなはまやらわがざだばぱぁゃ]/, 'あ'],
  [/[いきしちにひみりぎじぢびぴぃ]/, 'い'],
  [/[うくすつぬふむゆるぐずづぶぷぅゅゔ]/, 'う'],
  [/[えけせてねへめれげぜでべぺぇ]/, 'え'],
  [/[おこそとのほもよろをごぞどぼぽぉょ]/, 'お'],
]

/**
 * Two spellings of the same sound become equal: kana of either kind, romaji, spaces and ～ left out, and ー
 * written as the vowel it lengthens (コーヒー = koohii = ko-hi-).
 */
export function soundKey(text: string): string {
  const kana = romajiToHiragana(toHiragana(text.normalize('NFKC'))).replace(/[\s~〜～。、.,・]/g, '')
  let out = ''
  for (const c of kana) out += c === 'ー' ? (VOWEL.find(([re]) => re.test(out.at(-1) ?? ''))?.[1] ?? c) : c
  return out
}
