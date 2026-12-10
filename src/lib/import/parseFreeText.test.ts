import { describe, expect, it } from 'vitest';
import sample from './fixtures/freetext-sample.txt?raw';
import { parseFreeText } from './parseFreeText';
import { recomputeStatus } from './types';
import type { ImportItem } from './types';

const codes = (it: ImportItem) => it.warnings.map((w) => w.code);

function only(text: string): ImportItem {
  const { items } = parseFreeText(text);
  expect(items).toHaveLength(1);
  return items[0] as ImportItem;
}

describe('parseFreeText — sample from requirements §4', () => {
  const { items } = parseFreeText(sample);
  const at = (i: number) => items[i] as ImportItem;

  it('yields 8 items in source order', () => {
    expect(sample.split('\n').filter((l) => l !== '')).toHaveLength(10);
    expect(items).toHaveLength(8);
    expect(items.every((x) => x.origin === 'line')).toBe(true);
  });

  it('1: reading block without a kanji, note says 3 readings but lists 2', () => {
    const b = at(0);
    expect(b.kind).toBe('kanjiReadings');
    expect(b.word).toBe('');
    expect(b.readings).toEqual(['かか.える', 'だ.く']);
    expect(b.readingDotted).toBe('かか.える、だ.く');
    expect(b.reading).toBe('かかえる、だく');
    expect(b.meaning).toBe('');
    expect(b.hanviet).toBeUndefined();
    expect(b.expectedCount).toBe(3);
    expect(b.index).toBe(1);
    expect(b.lineEnd).toBe(3);
    expect(b.source).toBe('かか.える\nだ.く\n( 3 cách đọc )');
    expect(b.status).toBe('error');
    expect(codes(b)).toEqual(['block-no-kanji', 'block-missing-readings']);
    expect(b.warnings[0]?.message).toBe('Dòng 1: khối cách đọc chưa có chữ Hán, hãy gõ chữ vào ô Từ');
    expect(b.warnings[1]?.message).toContain('3 cách đọc');
    expect(b.warnings[1]?.message).toContain('2');
  });

  it.each([
    [1, 4, 'さんれつ', 'さんれつ', 'tham dự, tham gia', undefined],
    [2, 5, '予防', 'よぼう', 'Phòng ngừa, đề phòng', 'DƯ PHÒNG'],
    [3, 6, '守衛', 'しゅせい', 'bảo vệ', 'THỦ VỆ'],
    [4, 7, '縮小', 'しゅくしょう', 'thu hẹp, thu nhỏ', 'SÚC TIỂU'],
    [5, 8, '一致', 'いっち', 'nhất trí, thống nhất, giống nhau', 'NHẤT TRÍ'],
    [6, 9, '潰す', 'つぶす', 'giết, làm mất, nghiền nát, đập bẹp', undefined],
    [7, 10, '粗末', 'そまつ', 'Sự hèn mọn; thô sơ, sơ sài (đồ ăn)', 'THÔ MẠT'],
  ] as const)('%i: line %i → %s', (i, line, word, reading, meaning, hanviet) => {
    const x = at(i);
    expect(x.kind).toBe('word');
    expect(x.index).toBe(line);
    expect(x.lineEnd).toBeUndefined();
    expect(x.word).toBe(word);
    expect(x.reading).toBe(reading);
    expect(x.readingDotted).toBeUndefined();
    expect(x.meaning).toBe(meaning);
    expect(x.hanviet).toBe(hanviet);
    expect(x.source).toBe(sample.split('\n')[line - 1]);
    expect(x.status).toBe('ok');
    expect(x.warnings).toEqual([]);
  });

  it.todo('GĐ2: gợi ý 抱 cho khối かか.える / だ.く (KANJIDIC)');
  it.todo('GĐ2: gợi ý dạng kanji 参列 cho さんれつ (JMdict)');
  it.todo('GĐ2: 守衛 — "JMdict đọc là しゅえい"');
  it.todo('GĐ2: 潰す — "Thiếu Hán Việt, điền sẵn để duyệt"');
  it.todo('GĐ2: khối thiếu cách đọc — đề xuất cách đọc còn lại từ KANJIDIC');
});

describe('parseFreeText — reading blocks', () => {
  it('attaches a block to a lone kanji on the line just before it', () => {
    const x = only('抱\nかか.える\nだ.く');
    expect(x.kind).toBe('kanjiReadings');
    expect(x.word).toBe('抱');
    expect(x.readings).toEqual(['かか.える', 'だ.く']);
    expect(x.reading).toBe('かかえる、だく');
    expect(x.expectedCount).toBeUndefined();
    expect(x.index).toBe(1);
    expect(x.lineEnd).toBe(3);
    expect(x.status).toBe('ok');
    expect(x.warnings).toEqual([]);
  });

  it('becomes ok once the user types the kanji and the missing reading', () => {
    const block = parseFreeText(sample).items[0] as ImportItem;
    const named = recomputeStatus({ ...block, word: '抱' });
    expect(codes(named)).toEqual(['block-missing-readings']);
    expect(named.status).toBe('warning');
    const full = recomputeStatus({
      ...named,
      readingDotted: 'かか.える、だ.く、ほう',
      reading: 'かかえる、だく、ほう',
    });
    expect(full.warnings).toEqual([]);
    expect(full.status).toBe('ok');
  });

  it('rejects more than one kanji in the word of a block', () => {
    const block = parseFreeText(sample).items[0] as ImportItem;
    const r = recomputeStatus({ ...block, word: '抱く', expectedCount: undefined });
    expect(codes(r)).toEqual(['block-no-kanji']);
    expect(r.status).toBe('error');
  });

  it('a blank line ends a block', () => {
    const { items } = parseFreeText('抱\n\nかか.える');
    expect(items).toHaveLength(2);
    expect(items[1]?.word).toBe('');
    expect(codes(items[1] as ImportItem)).toEqual(['block-no-kanji']);
  });
});

describe('parseFreeText — word lines', () => {
  it('skips comments and blank lines, numbering by source line', () => {
    const x = only('# ghi chú\n\n猫,ねこ mèo');
    expect(x.index).toBe(3);
    expect(x.word).toBe('猫');
  });

  it('does not take TV (no vowel) as Hán Việt', () => {
    const x = only('猫,ねこ mèo TV');
    expect(x.meaning).toBe('mèo TV');
    expect(x.hanviet).toBeUndefined();
  });

  it('does not take N3 (digit) as Hán Việt', () => {
    const x = only('猫,ねこ mèo N3');
    expect(x.meaning).toBe('mèo N3');
    expect(x.hanviet).toBeUndefined();
  });

  it('keeps Hán Việt whose syllable count differs, with hanviet-count', () => {
    const x = only('人,ひと người NHÂN DÂN');
    expect(x.hanviet).toBe('NHÂN DÂN');
    expect(x.meaning).toBe('người');
    expect(codes(x)).toEqual(['hanviet-count']);
    expect(x.status).toBe('warning');
  });

  it('looks for Hán Việt only when the word has kanji', () => {
    const x = only('ねこ,mèo MÈO');
    expect(x.hanviet).toBeUndefined();
    expect(x.meaning).toBe('mèo MÈO');
  });

  it('without a comma takes the first Japanese token as the word', () => {
    const x = only('学校 がっこう trường học');
    expect(x.word).toBe('学校');
    expect(x.reading).toBe('がっこう');
    expect(x.meaning).toBe('trường học');
  });

  it('ends the word at the first space even when the meaning has a comma', () => {
    const x = only('学校 がっこう trường học, ngôi trường');
    expect(x.word).toBe('学校');
    expect(x.reading).toBe('がっこう');
    expect(x.meaning).toBe('trường học, ngôi trường');
    expect(x.status).toBe('ok');
  });

  it('splits word, reading and Hán Việt by spaces with a comma in the meaning', () => {
    const x = only('守衛 しゅせい THỦ VỆ bảo vệ, canh gác');
    expect(x.word).toBe('守衛');
    expect(x.reading).toBe('しゅせい');
    expect(x.hanviet).toBe('THỦ VỆ');
    expect(x.meaning).toBe('bảo vệ, canh gác');
    expect(x.status).toBe('ok');
  });

  it('accepts _ as the word and reading separator', () => {
    const x = only('粗末_そまつ_thô sơ');
    expect(x.word).toBe('粗末');
    expect(x.reading).toBe('そまつ');
    expect(x.meaning).toBe('thô sơ');
    expect(x.status).toBe('ok');
  });

  it('takes the reading only when the whole next token is kana', () => {
    const x = only('猫,ねこmèo con');
    expect(x.reading).toBe('');
    expect(x.meaning).toBe('ねこmèo con');
  });

  it('accepts Latin letters in a word that also has kana or kanji', () => {
    const t = only('Tシャツ,ティーシャツ áo phông');
    expect(t.status).toBe('ok');
    expect(t.word).toBe('Tシャツ');
    expect(t.reading).toBe('ティーシャツ');
    expect(t.meaning).toBe('áo phông');
    expect(only('Ｊリーグ,じぇいりーぐ giải bóng đá Nhật').word).toBe('Jリーグ');
  });

  it('flags a word with Vietnamese letters as unparseable', () => {
    const x = only('猫mèo,ねこ');
    expect(x.status).toBe('error');
    expect(codes(x)).toContain('unparseable');
    expect(x.word).toBe('');
  });

  it('accepts 、 and tab as the word separator', () => {
    expect(only('学校、がっこう trường học').word).toBe('学校');
    expect(only('学校\tがっこう\ttrường học').meaning).toBe('trường học');
  });

  it('keeps the dotted reading for display and grades on the plain one', () => {
    const x = only('抱く,だ.く ôm');
    expect(x.reading).toBe('だく');
    expect(x.readingDotted).toBe('だ.く');
    expect(x.meaning).toBe('ôm');
  });

  it('flags a line without meaning as missing-meaning', () => {
    const x = only('学校,がっこう');
    expect(x.status).toBe('error');
    expect(codes(x)).toEqual(['missing-meaning']);
    expect(x.warnings[0]?.message).toBe('Dòng 1: thiếu nghĩa');
  });

  it('flags a line without a Japanese word as unparseable until fixed', () => {
    const x = only('hello world');
    expect(x.status).toBe('error');
    expect(codes(x)).toContain('unparseable');
    expect(x.source).toBe('hello world');
    const fixed = recomputeStatus({ ...x, word: '猫', reading: 'ねこ', meaning: 'mèo' });
    expect(fixed.warnings).toEqual([]);
    expect(fixed.status).toBe('ok');
  });

  it('gives the same result for CRLF, full-width space and full-width comma', () => {
    const messy = sample
      .replace(/\n/g, '\r\n')
      .replace('予防,', '予防\uff0c')
      .replace('しゅせい ', 'しゅせい\u3000')
      .replace('thu hẹp, thu', 'thu hẹp\uff0c\u00a0thu');
    expect(messy).not.toBe(sample);
    expect(parseFreeText(messy)).toEqual(parseFreeText(sample));
  });

  it('ignores a leading BOM', () => {
    expect(parseFreeText('\ufeff' + sample)).toEqual(parseFreeText(sample));
  });
});
