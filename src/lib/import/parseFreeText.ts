import { hasKanji, isJapanese, isKanaChar, isKanaString, isKanjiChar } from '../kana/detect';
import { isHanVietToken } from './hanviet';
import { cleanText, stripBom } from './normalizeJson';
import { itemLabel, recomputeStatus, registerValidator } from './types';
import type { ImportItem, ImportWarning, ParseResult } from './types';

const warn = (it: ImportItem, code: string, message: string): ImportWarning => ({
  code,
  message: `${itemLabel(it)}: ${message}`,
});

/** Các cách đọc sẽ được ghi, cùng luật với `addNote`: `readingDotted ?? reading` tách theo `、`. */
function savedReadings(it: ImportItem): string[] {
  return (it.readingDotted ?? it.reading)
    .split('、')
    .map((r) => r.trim())
    .filter((r) => r !== '');
}

// Đăng ký một lần khi nạp module (sổ đăng ký là toàn cục).
registerValidator({
  codes: ['block-no-kanji', 'block-missing-readings'],
  errorCodes: ['block-no-kanji'],
  run: (it) => {
    if (it.kind !== 'kanjiReadings') return [];
    const out: ImportWarning[] = [];
    const word = it.word.trim();
    if (!hasKanji(word)) {
      out.push(warn(it, 'block-no-kanji', 'khối cách đọc chưa có chữ Hán, hãy gõ chữ vào ô Từ'));
    } else if ([...word].length !== 1) {
      out.push(warn(it, 'block-no-kanji', 'khối cách đọc chỉ gắn với đúng một chữ Hán'));
    }
    const n = savedReadings(it).length;
    if (it.expectedCount !== undefined && n < it.expectedCount) {
      out.push(
        warn(it, 'block-missing-readings', `ghi chú nói ${it.expectedCount} cách đọc nhưng chỉ có ${n}`),
      );
    }
    return out;
  },
});

// Dòng không đọc được: giữ đến khi người dùng nhập từ hoặc nghĩa.
registerValidator({
  codes: ['unparseable'],
  errorCodes: ['unparseable'],
  run: (it) =>
    it.word.trim() === '' && it.meaning.trim() === ''
      ? it.warnings.filter((x) => x.code === 'unparseable')
      : [],
});

/** Dấu ngăn thừa bám đầu/cuối một phần (§4 bước 3, 5). */
const EDGE_SEPS = /^[,_\-\s、]+|[,_\-\s、]+$/g;
const LEAD_SEPS = /^[,_\-\s、]+/;

/**
 * Tách token đầu (từ hoặc cách đọc) tới dấu ngăn đầu tiên trong `, 、 _` và khoảng trắng
 * (§4: các phần ngăn bằng dấu phẩy, dấu cách hoặc `_`); phần sau đã bỏ dấu ngăn bám đầu.
 */
function splitToken(s: string): [string, string] {
  const b = /[,、_\s]/.exec(s);
  return b ? [s.slice(0, b.index), s.slice(b.index).replace(LEAD_SEPS, '')] : [s, ''];
}

type LineKind = 'skip' | 'reading' | 'note' | 'kanji' | 'other';

function classify(line: string): LineKind {
  if (line === '' || line.startsWith('#')) return 'skip';
  const c = cleanText(line);
  if (isKanaString(c, { allowDot: true }) && [...c].some(isKanaChar)) return 'reading';
  if (/^\(.*\)$/.test(c)) return 'note';
  if ([...c].length === 1 && isKanjiChar(c)) return 'kanji';
  return 'other';
}

function newItem(index: number, source: string, kind: ImportItem['kind']): ImportItem {
  return {
    index,
    origin: 'line',
    source,
    kind,
    word: '',
    reading: '',
    meaning: '',
    tags: [],
    examples: [],
    status: 'ok',
    warnings: [],
  };
}

/** Khối cách đọc ở các dòng [from, to) (chỉ số 0), `word` là chữ Hán đứng riêng ngay trước khối hoặc ''. */
function blockItem(lines: string[], kinds: LineKind[], first: number, from: number, to: number, word: string) {
  const readings: string[] = [];
  let expectedCount: number | undefined;
  for (let i = from; i < to; i++) {
    const c = cleanText(lines[i] ?? '');
    if (kinds[i] === 'reading') {
      readings.push(c);
    } else {
      const m = /(\d+)\s*cách\s*đọc/iu.exec(c);
      if (m && expectedCount === undefined) expectedCount = Number(m[1]);
    }
  }
  const dotted = readings.join('、');
  const item = newItem(first + 1, lines.slice(first, to).join('\n'), 'kanjiReadings');
  item.lineEnd = to;
  item.word = word;
  item.readings = readings;
  item.reading = dotted.replace(/\./g, '');
  if (dotted.includes('.')) item.readingDotted = dotted;
  if (expectedCount !== undefined) item.expectedCount = expectedCount;
  return recomputeStatus(item);
}

/** Tách chuỗi Hán Việt dài nhất (token viết hoa liên tiếp) khỏi `rest`. */
function takeHanViet(rest: string): { hanviet?: string; rest: string } {
  const tokens = [...rest.matchAll(/\S+/g)].map((m) => {
    const lead = LEAD_SEPS.exec(m[0])?.[0].length ?? 0;
    const core = m[0].slice(lead).replace(/[,_\-、]+$/, '');
    const start = m.index + lead;
    return { core, start, end: start + core.length };
  });
  let best: [number, number] | undefined;
  for (let a = 0; a < tokens.length; a++) {
    let b = a;
    while (b < tokens.length && isHanVietToken(tokens[b]?.core ?? '')) b++;
    if (b > a && (best === undefined || b - a > best[1] - best[0])) best = [a, b];
    a = Math.max(a, b - 1);
  }
  if (best === undefined) return { rest };
  const run = tokens.slice(best[0], best[1]);
  const start = run[0]?.start ?? 0;
  const end = run[run.length - 1]?.end ?? 0;
  return {
    hanviet: run.map((t) => t.core).join(' '),
    rest: `${rest.slice(0, start)} ${rest.slice(end)}`,
  };
}

function cleanMeaning(s: string): string {
  return s
    .replace(/\s*(?:,\s*)+/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(EDGE_SEPS, '');
}

function lineItem(line: string, index: number): ImportItem {
  const item = newItem(index, line, 'word');
  const [word, afterWord] = splitToken(cleanText(line));
  let rest = afterWord;
  if (!isJapanese(word) || /\p{Script=Latin}/u.test(word)) {
    item.warnings.push(warn(item, 'unparseable', 'không tách được từ tiếng Nhật ở dòng này, hãy sửa tay'));
    return recomputeStatus(item);
  }
  item.word = word;

  if (isKanaString(word)) {
    item.reading = word;
  } else {
    const [head, after] = splitToken(rest);
    if (isKanaString(head, { allowDot: true }) && [...head].some(isKanaChar)) {
      item.reading = head;
      rest = after;
    }
  }
  if (item.reading.includes('.')) {
    item.readingDotted = item.reading;
    item.reading = item.reading.replace(/\./g, '');
  }

  if (hasKanji(word)) {
    const hv = takeHanViet(rest);
    rest = hv.rest;
    if (hv.hanviet !== undefined) item.hanviet = hv.hanviet;
  }
  item.meaning = cleanMeaning(rest);
  return recomputeStatus(item);
}

/** Phân tích văn bản tự do (TK §8.4, §4): mỗi dòng một từ, khối cách đọc thành mục `kanjiReadings`. */
export function parseFreeText(text: string): ParseResult {
  const lines = stripBom(text)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u3000\u00a0]/g, ' ')
    .replace(/\uff0c/g, ',')
    .split('\n')
    .map((l) => l.trim());
  const kinds = lines.map(classify);
  const isBlockLine = (i: number) => kinds[i] === 'reading' || kinds[i] === 'note';

  const items: ImportItem[] = [];
  for (let i = 0; i < lines.length; ) {
    const kind = kinds[i];
    if (kind === 'skip') {
      i++;
      continue;
    }
    const from = kind === 'kanji' ? i + 1 : i;
    let to = from;
    while (to < lines.length && isBlockLine(to)) to++;
    if (kinds.slice(from, to).includes('reading')) {
      items.push(blockItem(lines, kinds, i, from, to, kind === 'kanji' ? cleanText(lines[i] ?? '') : ''));
      i = to;
    } else {
      items.push(lineItem(lines[i] ?? '', i + 1));
      i++;
    }
  }
  return { items };
}
