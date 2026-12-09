import { toHiragana, toKana } from 'wanakana';

// Dấu câu/khoảng trắng bị bỏ (kể cả toàn góc); giữ ' vì romaji dùng n' cho ん.
const STRIP_KANA = /[\s.,;:!?"()[\]{}、。，．！？；：「」『』（）・]/g;
const STRIP_EDGE_PUNCT = /^[\s\p{P}]+|[\s\p{P}]+$/gu;

export function normalizeKanaAnswer(input: string): string {
  return toHiragana(input.toLowerCase().replace(STRIP_KANA, ''));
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
  return targets.some((t) => normalizeKanaAnswer(t) === n);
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
