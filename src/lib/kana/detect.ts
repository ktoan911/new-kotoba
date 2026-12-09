export function isKanaChar(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0;
  return (
    (c >= 0x3041 && c <= 0x3096) || // hiragana
    (c >= 0x309d && c <= 0x309f) ||
    (c >= 0x30a1 && c <= 0x30fa) || // katakana
    (c >= 0x30fd && c <= 0x30ff) ||
    c === 0x30fc || // ー
    c === 0x30fb // ・
  );
}

export function isKanjiChar(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0;
  return (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || c === 0x3005;
}

export function isKanaString(s: string, opts: { allowDot?: boolean } = {}): boolean {
  if (s.length === 0) return false;
  return [...s].every((ch) => isKanaChar(ch) || (opts.allowDot === true && ch === '.'));
}

export function hasKanji(s: string): boolean {
  return [...s].some(isKanjiChar);
}

export function kanjiChars(s: string): string[] {
  return [...s].filter(isKanjiChar);
}

export function isJapanese(s: string): boolean {
  return [...s].some((ch) => isKanaChar(ch) || isKanjiChar(ch));
}
