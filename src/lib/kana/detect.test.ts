import { describe, expect, it } from 'vitest';
import { hasKanji, isJapanese, isKanaChar, isKanaString, isKanjiChar, kanjiChars } from './detect';

describe('detect', () => {
  it('nhận diện ký tự kana và kanji', () => {
    expect(isKanaChar('あ')).toBe(true);
    expect(isKanaChar('ア')).toBe(true);
    expect(isKanaChar('ー')).toBe(true);
    expect(isKanaChar('・')).toBe(true);
    expect(isKanaChar('a')).toBe(false);
    expect(isKanjiChar('潰')).toBe(true);
    expect(isKanjiChar('々')).toBe(true);
    expect(isKanjiChar('あ')).toBe(false);
  });

  it('isKanaString', () => {
    expect(isKanaString('さんれつ')).toBe(true);
    expect(isKanaString('かか.える')).toBe(false);
    expect(isKanaString('かか.える', { allowDot: true })).toBe(true);
    expect(isKanaString('')).toBe(false);
    expect(isKanaString('かa')).toBe(false);
  });

  it('hasKanji, kanjiChars, isJapanese', () => {
    expect(hasKanji('潰す')).toBe(true);
    expect(hasKanji('つぶす')).toBe(false);
    expect(kanjiChars('予防')).toEqual(['予', '防']);
    expect(isJapanese('abc')).toBe(false);
    expect(isJapanese('aあ')).toBe(true);
    expect(isJapanese('a防')).toBe(true);
  });
});
