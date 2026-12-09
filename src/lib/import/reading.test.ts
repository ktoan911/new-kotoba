import { describe, expect, it } from 'vitest';
import { normalizeReadingField } from './reading';

describe('normalizeReadingField', () => {
  it('turns a romaji reading into hiragana', () => {
    expect(normalizeReadingField('勉強', 'benkyou')).toEqual({ reading: 'べんきょう' });
  });

  it('keeps okurigana dots of a romaji reading in readingDotted', () => {
    expect(normalizeReadingField('食べる', 'ta.beru')).toEqual({ reading: 'たべる', readingDotted: 'た.べる' });
  });

  it('a kana-only word with no reading reads as itself', () => {
    expect(normalizeReadingField('ありがとう', '')).toEqual({ reading: 'ありがとう' });
  });

  it('a word with kanji and no reading stays without one', () => {
    expect(normalizeReadingField('勉強', '')).toEqual({ reading: '' });
  });

  it('dots count as okurigana only in a kana reading', () => {
    expect(normalizeReadingField('抱える', 'かか.える')).toEqual({ reading: 'かかえる', readingDotted: 'かか.える' });
    expect(normalizeReadingField('抱える', '抱.える')).toEqual({ reading: '抱.える' });
  });
});
