import { describe, expect, it } from 'vitest';
import {
  matchesMeaning,
  matchesReading,
  normalizeKanaAnswer,
  normalizeVietnamese,
  previewKana,
  splitReadings,
} from './normalize';

describe('normalizeKanaAnswer', () => {
  it('romaji sang hiragana', () => {
    expect(normalizeKanaAnswer('gakkou')).toBe('がっこう');
    expect(normalizeKanaAnswer('shinbun')).toBe('しんぶん');
    expect(normalizeKanaAnswer('dakU')).toBe('だく');
  });
  it('katakana sang hiragana, bỏ khoảng trắng, dấu câu và dấu chấm', () => {
    expect(normalizeKanaAnswer('ベンキョウ')).toBe('べんきょう');
    expect(normalizeKanaAnswer(' べん　きょう。')).toBe('べんきょう');
    expect(normalizeKanaAnswer('かか.える')).toBe('かかえる');
  });
});

describe('matchesReading', () => {
  const t = ['べんきょう'];
  it('khớp romaji, hiragana, katakana', () => {
    expect(matchesReading('benkyou', t)).toBe(true);
    expect(matchesReading('べんきょう', t)).toBe(true);
    expect(matchesReading('ベンキョウ', t)).toBe(true);
  });
  it('khớp một trong nhiều cách đọc', () => {
    expect(matchesReading('dakU', splitReadings('かかえる、だく'))).toBe(true);
    expect(matchesReading('かかえる', ['だく'])).toBe(false);
  });
  it('đáp án rỗng không khớp', () => {
    expect(matchesReading('', [''])).toBe(false);
  });
  it('splitReadings tách theo 、 / ,', () => {
    expect(splitReadings('a、b/c, d')).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('tiếng Việt', () => {
  it('normalizeVietnamese', () => {
    expect(normalizeVietnamese('  Đồ  Ăn! ')).toBe('do an');
  });
  it('matchesMeaning', () => {
    expect(matchesMeaning('Hoc tap', 'học tập, sự học')).toBe(true);
    expect(matchesMeaning('sự học', 'học tập, sự học')).toBe(true);
    expect(matchesMeaning('đồ ăn', 'thô sơ (đồ ăn)')).toBe(false);
    expect(matchesMeaning('thô sơ', 'thô sơ (đồ ăn); giản dị')).toBe(true);
    expect(matchesMeaning('', 'học')).toBe(false);
  });
});

describe('previewKana', () => {
  it('chuyển romaji, rỗng nếu không có chữ Latin', () => {
    expect(previewKana('benkyou')).toBe('べんきょう');
    expect(previewKana('べんきょう')).toBe('');
    expect(previewKana('')).toBe('');
  });
});
