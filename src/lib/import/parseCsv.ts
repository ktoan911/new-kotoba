import { canonicalField, normalizeRecord, stripBom } from './normalizeJson';
import type { ParseResult } from './types';

const DELIMS = [',', ';', '\t'] as const;

function guessDelimiter(firstLine: string): string {
  let best: string = ',';
  let bestCount = 0;
  for (const d of DELIMS) {
    let inQuotes = false;
    let n = 0;
    for (const ch of firstLine) {
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === d && !inQuotes) n++;
    }
    if (n > bestCount) {
      best = d;
      bestCount = n;
    }
  }
  return best;
}

/** RFC 4180; trả null nếu có dấu ngoặc kép chưa đóng. */
function parseRows(text: string, delim: string): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') inQuotes = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (inQuotes) return null;
  row.push(cell);
  rows.push(row);
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const NO_HEADER =
  'Không thấy dòng tiêu đề (ví dụ: word,reading,meaning). Nếu file không có tiêu đề, hãy dùng chế độ văn bản tự do.';

export function parseCsv(text: string): ParseResult {
  const clean = stripBom(text).replace(/\r\n?/g, '\n');
  const firstLine = clean.split('\n').find((l) => l.trim() !== '') ?? '';
  const rows = parseRows(clean, guessDelimiter(firstLine));
  if (rows === null) {
    return { items: [], fatal: 'File CSV bị lỗi: có dấu ngoặc kép chưa đóng, chưa ghi gì cả.' };
  }
  const header = rows[0];
  if (header === undefined || !header.some((h) => canonicalField(h) === 'word')) {
    return { items: [], fatal: NO_HEADER };
  }
  const items = rows.slice(1).map((cells, i) => {
    const raw: Record<string, unknown> = {};
    header.forEach((h, c) => {
      const v = cells[c];
      if (v !== undefined && (raw[h] === undefined || raw[h] === '')) raw[h] = v;
    });
    return normalizeRecord(raw, i + 1);
  });
  if (items.length === 0) return { items, fatal: 'File CSV chỉ có dòng tiêu đề, không có từ nào.' };
  return { items };
}
