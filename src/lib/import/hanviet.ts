import { kanjiChars } from '../kana/detect';

/** Âm tiết Hán Việt: chữ Latin viết hoa toàn bộ, không chữ số, có ít nhất một nguyên âm. */
export function isHanVietToken(token: string): boolean {
  if (!/^\p{Script=Latin}+$/u.test(token)) return false;
  if (token !== token.toLocaleUpperCase('vi') || token === token.toLocaleLowerCase('vi')) {
    return false;
  }
  const base = token.normalize('NFD').replace(/\p{M}/gu, '');
  return /[AEIOUY]/.test(base);
}

export function hanVietSyllables(s: string): string[] {
  return s.split(/\s+/).filter((t) => t !== '');
}

export function isValidHanViet(s: string): boolean {
  const tokens = hanVietSyllables(s);
  return tokens.length > 0 && tokens.every(isHanVietToken);
}

export function kanjiCount(word: string): number {
  return kanjiChars(word).length;
}
