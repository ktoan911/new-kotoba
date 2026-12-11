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

/** Trim, NFC, CRLF/CR to LF. */
export function normalizeFace(s: string): string {
  return s.replace(/\r\n?/g, '\n').normalize('NFC').trim();
}

function prepare(text: string): string {
  return (text.startsWith('\uFEFF') ? text.slice(1) : text).replace(/\r\n?/g, '\n');
}

export function detectFaceSep(text: string): 'tab' | 'dash' | 'comma' {
  const lines = prepare(text)
    .split('\n')
    .filter((l) => l.trim() !== '');
  if (lines.length === 0) return 'tab';
  const candidates: ['tab' | 'dash' | 'comma', string][] = [
    ['tab', '\t'],
    ['dash', DASH],
    ['comma', ','],
  ];
  for (const [name, token] of candidates) {
    const n = lines.filter((l) => l.includes(token)).length;
    if (n / lines.length >= 0.8) return name;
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
    else if (ch === '\t' && face === 'tab') cellStart = true;
    else if (ch !== ' ') cellStart = false;
    i++;
  }
  records.push({ start, text: text.slice(start) });
  return records;
}

/** RFC 4180 cells of one record with a tab delimiter (newlines stay literal). */
function tabCells(rec: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let inQuotes = false;
  let cellStart = true;
  for (let i = 0; i < rec.length; i++) {
    const ch = rec[i] as string;
    if (inQuotes) {
      if (ch === '"') {
        if (rec[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"' && cellStart) {
      inQuotes = true;
      cell = '';
    } else if (ch === '\t') {
      cells.push(cell);
      cell = '';
      cellStart = true;
      continue;
    } else {
      cell += ch;
      if (ch !== ' ') cellStart = false;
      continue;
    }
    cellStart = false;
  }
  cells.push(cell);
  return cells;
}

/** First cell may be quoted; split at the first comma outside quotes, rest verbatim. */
function commaFaces(rec: string): [string, string] {
  const lead = rec.length - rec.trimStart().length;
  if (rec[lead] === '"') {
    let cell = '';
    for (let i = lead + 1; i < rec.length; i++) {
      if (rec[i] === '"') {
        if (rec[i + 1] === '"') {
          cell += '"';
          i++;
          continue;
        }
        const rest = rec.slice(i + 1);
        const tail = rest.trimStart();
        if (tail === '') return [cell, ''];
        if (tail[0] === ',') return [cell, tail.slice(1)];
        break; // junk after the closing quote: fall back to a plain split
      }
      cell += rec[i];
    }
  }
  const k = rec.indexOf(',');
  return k < 0 ? [rec, ''] : [rec.slice(0, k), rec.slice(k + 1)];
}

function firstSplit(rec: string, token: string): [string, string] {
  const k = token === '' ? -1 : rec.indexOf(token);
  return k < 0 ? [rec, ''] : [rec.slice(0, k), rec.slice(k + token.length)];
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

export function splitCards(
  text: string,
  opts: { face: FaceSep; card: CardSep; swap: boolean },
): RawCard[] {
  const clean = prepare(text);
  const out: RawCard[] = [];
  for (const rec of cutRecords(clean, cardToken(opts.card), opts.face)) {
    const source = rec.text.trim();
    if (source === '') continue;
    const offset = rec.start + (rec.text.length - rec.text.trimStart().length);
    let line = 1;
    for (let i = clean.indexOf('\n'); i >= 0 && i < offset; i = clean.indexOf('\n', i + 1)) line++;
    const [a, b] = faces(rec.text, opts.face);
    const front = normalizeFace(a);
    const back = normalizeFace(b);
    out.push({ line, source, ...(opts.swap ? { front: back, back: front } : { front, back }) });
  }
  return out;
}

/**
 * Line of the first card that an unclosed quote ran on: with Tab or comma faces a quote that opens a cell
 * protects the card separator, so a stray `"` swallows every line after it into one card. Such a card spans
 * several lines and holds an odd number of quotes (a doubled `""` counts two). undefined when none does.
 */
export function unclosedQuoteLine(cards: RawCard[], face: FaceSep): number | undefined {
  if (face !== 'tab' && face !== 'comma') return undefined;
  const odd = (s: string) => (s.match(/"/g)?.length ?? 0) % 2 === 1;
  return cards.find((c) => c.source.includes('\n') && odd(c.source))?.line;
}
