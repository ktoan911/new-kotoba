import { toHiragana, toKana, toKatakana } from 'wanakana';

// Dấu câu/khoảng trắng bị bỏ (kể cả toàn góc); giữ ' vì romaji dùng n' cho ん.
const STRIP_KANA = /[\s.,;:!?"()[\]{}、。，．！？；：「」『』（）・]/g;
const STRIP_EDGE_PUNCT = /^[\s\p{P}]+|[\s\p{P}]+$/gu;

/**
 * Hiragana form of a typed answer or a stored reading. NFKC first, so full-width romaji and half-width
 * katakana compare like their usual forms. The long-vowel mark ー is kept on every side: wanakana would
 * otherwise turn it into a vowel only when the source is katakana, so ko-hi- / こーひー would never match
 * the stored コーヒー.
 */
export function normalizeKanaAnswer(input: string): string {
  return toHiragana(input.normalize('NFKC').toLowerCase().replace(STRIP_KANA, ''), { convertLongVowelMark: false });
}

/** ー written out as the vowel it lengthens (こーひー → こうひい), so kouhii and raamen also match. */
function expandLongVowels(hiragana: string): string {
  return toHiragana(toKatakana(hiragana));
}

export function splitReadings(s: string): string[] {
  return s
    .split(/[、/,]/)
    .map((x) => x.trim())
    .filter((x) => x.length > 0);
}

export function matchesReading(input: string, targets: string[]): boolean {
  const n = normalizeKanaAnswer(input);
  if (n === '') return false;
  const expanded = expandLongVowels(n);
  return targets.some((t) => {
    const nt = normalizeKanaAnswer(t);
    return nt === n || expandLongVowels(nt) === expanded;
  });
}

export function normalizeVietnamese(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(STRIP_EDGE_PUNCT, '');
}

export function matchesMeaning(input: string, meaning: string): boolean {
  const n = normalizeVietnamese(input);
  if (n === '') return false;
  return meaning
    .split(/[,;]/)
    .map((part) => normalizeVietnamese(part.replace(/\([^)]*\)/g, '')))
    .some((part) => part === n);
}

export function previewKana(input: string): string {
  return /[A-Za-z]/.test(input) ? toKana(input) : '';
}
