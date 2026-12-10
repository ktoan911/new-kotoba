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
  it('giữ dấu trường âm ー ở mọi kiểu gõ, NFKC trước', () => {
    expect(normalizeKanaAnswer('コーヒー')).toBe('こーひー');
    expect(normalizeKanaAnswer('ko-hi-')).toBe('こーひー');
    expect(normalizeKanaAnswer('ｺｰﾋｰ')).toBe('こーひー');
    expect(normalizeKanaAnswer('ＧＡＫＫＯＵ')).toBe('がっこう');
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
  // Katakana words with ー are stored with the mark; romaji "-" and hiragana "ー" must match them (§5).
  it.each([
    ['コーヒー', ['ko-hi-', 'こーひー', 'コーヒー', 'kouhii']],
    ['ラーメン', ['ra-men', 'らーめん', 'ラーメン', 'raamen']],
    ['テーブル', ['te-buru', 'てーぶる', 'テーブル']],
    ['スーパー', ['su-pa-', 'すーぱー', 'スーパー']],
  ])('khớp từ katakana có trường âm %s', (target, inputs) => {
    for (const input of inputs) expect(matchesReading(input, [target]), input).toBe(true)
  })
  it('trường âm không khớp với một từ khác', () => {
    expect(matchesReading('ko-ha-', ['コーヒー'])).toBe(false)
    expect(matchesReading('kohi', ['コーヒー'])).toBe(false)
  })
  it('romaji toàn góc và katakana nửa độ rộng', () => {
    expect(matchesReading('ｂｅｎｋｙｏｕ', ['べんきょう'])).toBe(true)
    expect(matchesReading('ｋｏ－ｈｉ－', ['コーヒー'])).toBe(true)
    expect(matchesReading('ｺｰﾋｰ', ['コーヒー'])).toBe(true)
    expect(matchesReading('ﾍﾞﾝｷｮｳ', ['べんきょう'])).toBe(true)
  })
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
