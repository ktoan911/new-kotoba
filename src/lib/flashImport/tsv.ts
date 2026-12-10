function cell(s: string): string {
  return /[\t\n\r"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One card per line, front TAB back; RFC 4180 quoting when a cell has a tab, newline or quote. */
export function exportTsv(cards: { front: string; back: string }[]): string {
  return cards.map((c) => `${cell(c.front)}\t${cell(c.back)}`).join('\n');
}
