import { isKanaString } from '../kana/detect';
import { normalizeKanaAnswer } from '../kana/normalize';
import { recomputeStatus } from './types';
import type { ImportItem, ImportWarning, ParseResult } from './types';

export function stripBom(s: string): string {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

const ALIASES: Record<string, string> = {
  word: 'word',
  kanji: 'word',
  reading: 'reading',
  kana: 'reading',
  hiragana: 'reading',
  furigana: 'reading',
  meaning: 'meaning',
  vi: 'meaning',
  nghia: 'meaning',
  nghĩa: 'meaning',
  hanviet: 'hanviet',
  han_viet: 'hanviet',
  hv: 'hanviet',
  pos: 'pos',
  type: 'pos',
  jlpt: 'jlpt',
  tags: 'tags',
  examples: 'examples',
  example: 'example',
  example_vi: 'example_vi',
  mnemonic: 'mnemonic',
  deck: 'deck',
};

/** Tên trường chuẩn của một khóa JSON/cột CSV, hoặc undefined nếu không nhận ra. */
export function canonicalField(key: string): string | undefined {
  return ALIASES[key.normalize('NFKC').trim().toLowerCase()];
}

/**
 * NFKC cho phần không phải kana/kanji (chữ Latin, số, dấu câu, khoảng trắng toàn góc),
 * riêng katakana nửa độ rộng đổi sang toàn độ rộng; kana và kanji còn lại giữ nguyên.
 */
export function cleanText(s: string): string {
  return s
    .split(/([぀-ヿ㐀-䶿一-鿿々]+)/)
    .map((part, i) => (i % 2 === 1 ? part : part.normalize('NFKC')))
    .join('')
    .replace(/[ｦ-ﾟ]+/g, (m) => m.normalize('NFKC'))
    .replace(/\s+/g, ' ')
    .trim();
}

function str(v: unknown): string {
  if (typeof v === 'string') return cleanText(v);
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function parseJlpt(v: unknown): 'N5' | 'N4' | 'N3' | 'N2' | 'N1' | undefined {
  const m = /^(?:jlpt\s*)?n?([1-5])$/i.exec(str(v));
  return m ? (`N${m[1]}` as 'N5' | 'N4' | 'N3' | 'N2' | 'N1') : undefined;
}

function parseTags(v: unknown): string[] {
  const parts = Array.isArray(v) ? v.map(str) : str(v).split(/[,;、]/);
  const out: string[] = [];
  for (const p of parts) {
    const t = cleanText(p);
    if (t !== '' && !out.includes(t)) out.push(t);
  }
  return out;
}

const ROMAJI = /^[A-Za-z][A-Za-z\s'.-]*$/;

export function normalizeRecord(raw: Record<string, unknown>, index: number): ImportItem {
  const f: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    const name = canonicalField(k);
    if (name === undefined) continue;
    if (f[name] === undefined || (str(f[name]) === '' && !Array.isArray(f[name]))) f[name] = v;
  }

  const warnings: ImportWarning[] = [];
  const warn = (code: string, message: string) =>
    warnings.push({ code, message: `Mục ${index}: ${message}` });

  const word = str(f.word);
  const meaning = str(f.meaning);

  // Cách đọc: romaji → hiragana, dấu chấm tách ra readingDotted.
  let reading = str(f.reading);
  let readingDotted: string | undefined;
  if (reading !== '' && ROMAJI.test(reading)) {
    reading = reading
      .split('.')
      .map((part) => normalizeKanaAnswer(part))
      .join('.');
  }
  if (reading === '' && word !== '' && isKanaString(word)) reading = word;
  if (isKanaString(reading, { allowDot: true }) && reading.includes('.')) {
    readingDotted = reading;
    reading = reading.replace(/\./g, '');
  }

  const hanviet = str(f.hanviet);

  const jlptRaw = str(f.jlpt);
  const jlpt = parseJlpt(f.jlpt);
  if (jlptRaw !== '' && jlpt === undefined) warn('jlpt-invalid', `JLPT "${jlptRaw}" không hợp lệ`);

  const examples: ImportItem['examples'] = [];
  if (Array.isArray(f.examples)) {
    for (const e of f.examples) {
      const o: Record<string, unknown> =
        typeof e === 'object' && e !== null ? (e as Record<string, unknown>) : { jp: e };
      const jp = str(o.jp);
      if (jp === '') {
        warn('example-invalid', 'có ví dụ thiếu câu tiếng Nhật, đã bỏ qua');
        continue;
      }
      const ex: ImportItem['examples'][number] = { jp };
      if (str(o.reading) !== '') ex.reading = str(o.reading);
      if (str(o.vi) !== '') ex.vi = str(o.vi);
      examples.push(ex);
    }
  }
  if (str(f.example) !== '') {
    const ex: ImportItem['examples'][number] = { jp: str(f.example) };
    if (str(f.example_vi) !== '') ex.vi = str(f.example_vi);
    examples.push(ex);
  }

  const item: ImportItem = {
    index,
    source: JSON.stringify(raw),
    origin: 'record',
    kind: 'word',
    word,
    reading,
    meaning,
    tags: parseTags(f.tags),
    examples,
    status: 'ok',
    warnings,
  };
  if (readingDotted !== undefined) item.readingDotted = readingDotted;
  if (hanviet !== '') item.hanviet = hanviet;
  if (str(f.pos) !== '') item.pos = str(f.pos);
  if (jlpt !== undefined) item.jlpt = jlpt;
  if (str(f.mnemonic) !== '') item.mnemonic = str(f.mnemonic);
  if (str(f.deck) !== '') item.deck = str(f.deck);
  if (str(raw.kind) === 'kanjiReadings') asReadingsBlock(item, raw.readings);
  return recomputeStatus(item);
}

/**
 * Bản ghi `{"kind": "kanjiReadings", "word": "抱", "readings": ["かか.える", "だ.く"]}` (file xuất của app)
 * thành mục khối cách đọc, giống khối trong văn bản tự do; thiếu `readings` thì lấy từ `reading` tách theo `、`.
 */
function asReadingsBlock(item: ImportItem, rawReadings: unknown): void {
  const list = Array.isArray(rawReadings)
    ? rawReadings.map(str)
    : rawReadings === undefined
      ? (item.readingDotted ?? item.reading).split('、')
      : str(rawReadings).split(/[,、]/);
  const readings = list.map((r) => cleanText(r)).filter((r) => r !== '');
  const dotted = readings.join('、');
  item.kind = 'kanjiReadings';
  item.readings = readings;
  item.reading = dotted.replace(/\./g, '');
  item.meaning = '';
  delete item.readingDotted;
  if (dotted.includes('.')) item.readingDotted = dotted;
}

export function normalizeJson(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(stripBom(text));
  } catch (e) {
    const pos = /position (\d+)/.exec(e instanceof Error ? e.message : '');
    const where = pos ? ` gần ký tự thứ ${pos[1]}` : '';
    return {
      items: [],
      fatal: `File JSON bị lỗi${where}. Hãy kiểm tra dấu ngoặc, dấu phẩy và dấu nháy, chưa ghi gì cả.`,
    };
  }

  let list: unknown;
  let fileDeck: string | undefined;
  if (Array.isArray(data)) {
    list = data;
  } else if (typeof data === 'object' && data !== null && 'words' in data) {
    const obj = data as { words: unknown; deck?: unknown };
    list = obj.words;
    if (typeof obj.deck === 'string' && cleanText(obj.deck) !== '') fileDeck = cleanText(obj.deck);
  }
  if (!Array.isArray(list)) {
    return {
      items: [],
      fatal: 'File JSON phải là một mảng các từ, hoặc một object có khóa "words".',
    };
  }
  if (list.length === 0) return { items: [], fatal: 'File JSON không có từ nào.' };

  const items = list.map((raw, i) => {
    if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
      return normalizeRecord(raw as Record<string, unknown>, i + 1);
    }
    const item = normalizeRecord({}, i + 1);
    item.source = JSON.stringify(raw) ?? '';
    item.warnings.unshift({ code: 'invalid-record', message: `Mục ${i + 1}: không phải một object từ vựng` });
    return item;
  });
  const result: ParseResult = { items };
  if (fileDeck !== undefined) result.fileDeck = fileDeck;
  return result;
}
