export type FaceSep = 'tab' | 'comma' | 'dash' | { custom: string };
export type CardSep = 'newline' | 'semicolon' | { custom: string };
export interface RawCard {
  /** 1-based line (after CRLF to LF) where the card starts. */
  line: number;
  /** Raw text of the whole card, from its start up to the card separator, trimmed. */
  source: string;
  front: string;
  back: string;
}

const DASH = ' - ';

/**
 * Invisible characters that come with text copied from web pages and PDFs: zero-width space, word joiner and
 * a stray BOM. They would make two equal faces differ. (The zero-width joiner stays: emoji are built with it.)
 */
const INVISIBLE = /[\u200B\u2060\uFEFF]/g;

/** Trim, NFC, CRLF/CR to LF, invisible characters dropped. */
export function normalizeFace(s: string): string {
  return s.replace(INVISIBLE, '').replace(/\r\n?/g, '\n').normalize('NFC').trim();
}

function prepare(text: string): string {
  return (text.startsWith('\uFEFF') ? text.slice(1) : text).replace(/\r\n?/g, '\n');
}

/** Anki plain-text exports start with `#separator:tab`, `#html:true`, `#notetype column:1`… lines. */
const ANKI_HEADER = /^#[a-z ]+:/i;

/** `text` (already prepared) without its leading Anki header lines, and how many lines that dropped. */
function skipHeader(text: string): { body: string; skipped: number } {
  let pos = 0;
  let skipped = 0;
  while (pos < text.length) {
    const nl = text.indexOf('\n', pos);
    const end = nl < 0 ? text.length : nl;
    if (!ANKI_HEADER.test(text.slice(pos, end))) break;
    pos = nl < 0 ? text.length : nl + 1;
    skipped++;
  }
  return { body: text.slice(pos), skipped };
}

export function detectFaceSep(text: string): 'tab' | 'dash' | 'comma' {
  const lines = skipHeader(prepare(text))
    .body
    .split('\n')
    .filter((l) => l.trim() !== '');
  if (lines.length === 0) return 'tab';
  const candidates: ['tab' | 'dash' | 'comma', string][] = [
    ['tab', '\t'],
    ['dash', DASH],
    ['comma', ','],
  ];
  // A Tab is never typed by accident, and a comma deck (Quizlet) often has many wrapped lines, so half the
  // lines are enough for those two. " - " needs 80%, and is tried before the comma.
  for (const [name, token] of candidates) {
    const n = lines.filter((l) => l.includes(token)).length;
    if (n / lines.length >= (name === 'dash' ? 0.8 : 0.5)) return name;
  }
  return 'tab';
}

function cardToken(card: CardSep): string {
  if (card === 'newline') return '\n';
  if (card === 'semicolon') return ';';
  return card.custom;
}

interface Rec {
  start: number;
  text: string;
}

/**
 * Cut the text into card records. For tab and comma faces, quotes (RFC 4180) that open a cell
 * protect the card separator, so quoted cells may span lines. An unclosed quote runs to the end.
 */
function cutRecords(text: string, token: string, face: FaceSep): Rec[] {
  if (token === '') return [{ start: 0, text }];
  const quoteCells = face === 'tab' || face === 'comma';
  const records: Rec[] = [];
  let start = 0;
  let inQuotes = false;
  let cellStart = true;
  let i = 0;
  while (i < text.length) {
    const ch = text[i] as string;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') i++;
        else inQuotes = false;
      }
      i++;
      continue;
    }
    if (text.startsWith(token, i)) {
      records.push({ start, text: text.slice(start, i) });
      i += token.length;
      start = i;
      cellStart = true;
      continue;
    }
    if (quoteCells && ch === '"' && cellStart) inQuotes = true;
    else if (ch === '\n' || (ch === '\t' && face === 'tab') || (ch === ',' && face === 'comma')) cellStart = true;
    else if (ch !== ' ') cellStart = false;
    i++;
  }
  records.push({ start, text: text.slice(start) });
  return records;
}

/**
 * The text of a cell that is quoted from `open` (the index of its opening quote), `""` read as `"`.
 * `end` is the index after the closing quote, or -1 when the quote never closes (the cell runs to the end).
 */
function readQuoted(s: string, open: number): { cell: string; end: number } {
  let cell = '';
  for (let i = open + 1; i < s.length; i++) {
    if (s[i] !== '"') cell += s[i];
    else if (s[i + 1] === '"') {
      cell += '"';
      i++;
    } else return { cell, end: i + 1 };
  }
  return { cell, end: -1 };
}

/**
 * Cells of one record with a tab delimiter (newlines stay literal). A cell that is quoted from its first
 * character to the closing quote is unquoted (RFC 4180); one that has text after the closing quote, like
 * `"to eat" (polite)`, is kept as written.
 */
function tabCells(rec: string): string[] {
  const cells: string[] = [];
  let pos = 0;
  for (;;) {
    let q = pos;
    while (rec[q] === ' ' || rec[q] === '\n') q++;
    if (rec[q] === '"') {
      const { cell, end } = readQuoted(rec, q);
      if (end < 0) {
        cells.push(cell);
        return cells;
      }
      let after = end;
      while (rec[after] === ' ') after++;
      if (after >= rec.length || rec[after] === '\t') {
        cells.push(cell);
        if (after >= rec.length) return cells;
        pos = after + 1;
        continue;
      }
      const tab = rec.indexOf('\t', end);
      cells.push(rec.slice(pos, tab < 0 ? rec.length : tab));
      if (tab < 0) return cells;
      pos = tab + 1;
      continue;
    }
    const tab = rec.indexOf('\t', pos);
    cells.push(rec.slice(pos, tab < 0 ? rec.length : tab));
    if (tab < 0) return cells;
    pos = tab + 1;
  }
}

/** The text of `s` when it is exactly one quoted cell (spaces around allowed); otherwise undefined. */
function wholeQuoted(s: string): string | undefined {
  const t = s.trim();
  if (t[0] !== '"') return undefined;
  const { cell, end } = readQuoted(t, 0);
  return end === t.length ? cell : undefined;
}

/** First cell may be quoted; split at the first comma outside quotes. The rest is one cell: unquoted when quoted whole, else verbatim. */
function commaFaces(rec: string): [string, string] {
  const lead = rec.length - rec.trimStart().length;
  const back = (rest: string): string => wholeQuoted(rest) ?? rest;
  if (rec[lead] === '"') {
    const { cell, end } = readQuoted(rec, lead);
    if (end >= 0) {
      const tail = rec.slice(end).trimStart();
      if (tail === '') return [cell, ''];
      if (tail[0] === ',') return [cell, back(tail.slice(1))];
      // junk after the closing quote: fall back to a plain split
    }
  }
  const k = rec.indexOf(',');
  return k < 0 ? [rec, ''] : [rec.slice(0, k), back(rec.slice(k + 1))];
}

function firstSplit(rec: string, token: string): [string, string] {
  const k = token === '' ? -1 : rec.indexOf(token);
  return k < 0 ? [rec, ''] : [rec.slice(0, k), rec.slice(k + token.length)];
}

/** Whether the record holds the face separator at all. */
function hasFaceSep(rec: string, face: FaceSep): boolean {
  if (face === 'tab') return rec.includes('\t');
  if (face === 'comma') return rec.includes(',');
  const token = face === 'dash' ? DASH : face.custom;
  return token !== '' && rec.includes(token);
}

function faces(rec: string, face: FaceSep): [string, string] {
  if (face === 'tab') {
    const cells = tabCells(rec).map(normalizeFace);
    const [front = '', ...rest] = cells;
    return [front, rest.filter((c) => c !== '').join('\n')];
  }
  if (face === 'comma') return commaFaces(rec);
  return firstSplit(rec, face === 'dash' ? DASH : face.custom);
}

/** An odd number of `"` (a doubled `""` counts two): a quote was left open. */
const odd = (s: string): boolean => (s.match(/"/g)?.length ?? 0) % 2 === 1;

/** Kana or kanji (CJK ideographs, compatibility ideographs, half-width katakana). */
const JAPANESE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]/;
/** A label or an explanation ("こと: …", "VD: …", "量る → …"), not a term. */
const NOT_A_TERM = /[:：→]/;

interface Row extends RawCard {
  /** The record holds the face separator. */
  sep: boolean;
  text: string;
}

/**
 * With a comma between the faces, a term may itself hold a comma after a short code ("Vnai, Vru + ように言う,…"):
 * when the part before the first comma is one short word, split at the first later comma whose left side is a term.
 */
function commaTermSplit(text: string): [string, string] | undefined {
  const first = text.indexOf(',');
  if (first < 0 || !/^\s*\S{1,6}$/.test(text.slice(0, first))) return undefined;
  for (let k = text.indexOf(',', first + 1); k >= 0; k = text.indexOf(',', k + 1)) {
    const front = normalizeFace(text.slice(0, k));
    const back = normalizeFace(text.slice(k + 1));
    if (looksLikeTerm(front) && back !== '') return [front, back];
  }
  return undefined;
}

function looksLikeTerm(front: string): boolean {
  return JAPANESE.test(front) && !NOT_A_TERM.test(front);
}

export function splitCards(
  text: string,
  opts: { face: FaceSep; card: CardSep; swap: boolean },
): RawCard[] {
  const { body: clean, skipped } = skipHeader(prepare(text));
  const rows: Row[] = [];
  const quotes = opts.face === 'tab' || opts.face === 'comma';
  // Records come in order, so lines are counted once across the text, not from its start for each record.
  let line = 1 + skipped;
  let counted = 0;
  for (const rec of cutRecords(clean, cardToken(opts.card), opts.face)) {
    const source = rec.text.trim();
    if (source === '') continue;
    const offset = rec.start + (rec.text.length - rec.text.trimStart().length);
    for (let i = clean.indexOf('\n', counted); i >= 0 && i < offset; i = clean.indexOf('\n', counted)) {
      line++;
      counted = i + 1;
    }
    const [a, b] = faces(rec.text, opts.face);
    rows.push({ line, source, front: normalizeFace(a), back: normalizeFace(b), sep: hasFaceSep(rec.text, opts.face), text: rec.text });
  }

  // In a Japanese deck (most full cards have kana or kanji on the left), a line whose left side is not a
  // Japanese term is a wrapped line of the card above: "Xin lỗi, tôi lạc đường." or "こと: dùng cho …".
  const full = rows.filter((r) => r.front !== '' && r.back !== '');
  const japaneseDeck = full.length > 0 && full.filter((r) => JAPANESE.test(r.front)).length / full.length >= 0.6;

  // Only a newline between cards is ambiguous (a definition may wrap onto the next line). With ";" or a custom
  // card separator every record is one card exactly as written.
  if (opts.card !== 'newline') {
    const exact = rows.map(({ line, source, front, back }) => ({ line, source, front, back }));
    return opts.swap ? exact.map((c) => ({ ...c, front: c.back, back: c.front })) : exact;
  }
  const out: RawCard[] = [];
  for (const r of rows) {
    const prev = out[out.length - 1];
    const unclosed = quotes && odd(r.source);
    // A card with a missing face is the rest of the card above's back (a definition that wrapped onto the
    // next line), joined with a newline. A line typed with the separator but nothing after it ("見つめる,")
    // is a card of its own still waiting for its back. A card an unclosed quote ran on is kept apart so
    // that warning still points at it.
    const wrapped = !r.sep || (r.front === '' && r.back !== '');
    let notTerm = japaneseDeck && r.sep && r.front !== '' && !looksLikeTerm(r.front);
    if (notTerm && opts.face === 'comma') {
      const split = commaTermSplit(r.text);
      if (split) {
        [r.front, r.back] = split;
        notTerm = false;
      }
    }
    if (prev && !unclosed && (wrapped || notTerm)) {
      const rest = notTerm ? normalizeFace(r.source) : r.front || r.back;
      prev.back = prev.back === '' ? rest : `${prev.back}\n${rest}`;
      prev.source = `${prev.source}\n${r.source}`;
      continue;
    }
    out.push({ line: r.line, source: r.source, front: r.front, back: r.back });
  }
  return opts.swap ? out.map((c) => ({ ...c, front: c.back, back: c.front })) : out;
}

/**
 * Line of the first card that an unclosed quote ran on: with Tab or comma faces a quote that opens a cell
 * protects the card separator, so a stray `"` swallows every line after it into one card. Such a card spans
 * several lines and holds an odd number of quotes (a doubled `""` counts two). undefined when none does.
 */
export function unclosedQuoteLine(cards: RawCard[], face: FaceSep): number | undefined {
  if (face !== 'tab' && face !== 'comma') return undefined;
  return cards.find((c) => c.source.includes('\n') && odd(c.source))?.line;
}
