import { describe, expect, it } from 'vitest';
import { canonicalField, normalizeJson, normalizeRecord, stripBom } from './normalizeJson';
import { recomputeStatus } from './types';

const SAMPLE = `[
  {
    "word": "勉強",
    "reading": "べんきょう",
    "meaning": "học tập, sự học",
    "hanviet": "MIỄN CƯỜNG",
    "pos": "danh từ, động từ する",
    "jlpt": "N5",
    "tags": ["bài 1"],
    "examples": [
      { "jp": "毎日日本語を勉強します。", "reading": "まいにちにほんごをべんきょうします。", "vi": "Mỗi ngày tôi học tiếng Nhật." }
    ],
    "mnemonic": "Gắng (miễn) sức (cường) thì mới học được"
  },
  { "word": "ありがとう", "meaning": "cảm ơn" }
]`;

describe('normalizeJson', () => {
  it('reads the requirements sample', () => {
    const r = normalizeJson(SAMPLE);
    expect(r.fatal).toBeUndefined();
    expect(r.items.map((i) => i.status)).toEqual(['ok', 'ok']);
    expect(r.items[0]?.hanviet).toBe('MIỄN CƯỜNG');
    expect(r.items[0]?.examples).toHaveLength(1);
    expect(r.items[1]?.reading).toBe('ありがとう');
    expect(r.items[1]?.index).toBe(2);
  });

  it('maps aliases, romaji, jlpt number, tags string, flat example', () => {
    const it0 = normalizeRecord(
      {
        kanji: '勉強',
        kana: 'benkyou',
        nghia: 'học',
        hv: 'MIỄN CƯỜNG',
        type: 'danh từ',
        jlpt: 5,
        tags: 'bài 1, n5',
        example: '勉強します。',
        example_vi: 'Tôi học.',
      },
      1,
    );
    expect(it0).toMatchObject({
      word: '勉強',
      reading: 'べんきょう',
      meaning: 'học',
      hanviet: 'MIỄN CƯỜNG',
      pos: 'danh từ',
      jlpt: 'N5',
      tags: ['bài 1', 'n5'],
      examples: [{ jp: '勉強します。', vi: 'Tôi học.' }],
      status: 'ok',
    });
  });

  it('handles BOM, CRLF and full-width spaces/commas', () => {
    const text = '﻿[\r\n{"word":"勉強","meaning":"học　tập，sự học","tags":"a，b","reading":"benkyou"}\r\n]';
    expect(stripBom(text).startsWith('[')).toBe(true);
    const r = normalizeJson(text);
    expect(r.items[0]).toMatchObject({ meaning: 'học tập,sự học', tags: ['a', 'b'], reading: 'べんきょう' });
  });

  it('converts half-width katakana but leaves kana/kanji alone', () => {
    const r = normalizeRecord({ word: 'ｺｰﾋｰ', meaning: 'cà phê' }, 1);
    expect(r.word).toBe('コーヒー');
    expect(normalizeRecord({ word: '勉強', meaning: 'x' }, 1).word).toBe('勉強');
  });

  it('wraps {deck, words}', () => {
    const r = normalizeJson('{"deck":"N3","words":[{"word":"猫","meaning":"mèo","reading":"ねこ"}]}');
    expect(r.fileDeck).toBe('N3');
    expect(r.items).toHaveLength(1);
  });

  it('reports missing meaning with index', () => {
    const r = normalizeJson(
      '[{"word":"a","meaning":"x"},{"word":"b","meaning":"y"},{"word":"猫","reading":"ねこ"}]',
    );
    const bad = r.items[2];
    expect(bad?.status).toBe('error');
    expect(bad?.index).toBe(3);
    expect(bad?.warnings.some((w) => w.message.includes('thiếu nghĩa'))).toBe(true);
  });

  it('reports missing word with index (§11: skipped, numbered)', () => {
    const r = normalizeJson('[{"word":"a","meaning":"x"},{"reading":"ねこ","meaning":"con mèo"}]');
    const bad = r.items[1];
    expect(bad?.status).toBe('error');
    expect(bad?.index).toBe(2);
    expect(bad?.warnings.some((w) => w.code === 'missing-word' && w.message.includes('thiếu từ'))).toBe(true);
  });

  it('reports broken JSON in Vietnamese without items', () => {
    const r = normalizeJson('[{"word": ');
    expect(r.fatal?.startsWith('File JSON bị lỗi')).toBe(true);
    expect(r.items).toEqual([]);
  });

  it('rejects wrong top-level shapes and non-object entries', () => {
    expect(normalizeJson('{"a":1}').fatal).toBeDefined();
    const r = normalizeJson('[5]');
    expect(r.items[0]?.status).toBe('error');
    expect(r.items[0]?.warnings[0]?.code).toBe('invalid-record');
  });

  it('splits dotted readings', () => {
    const r = normalizeRecord({ word: '抱える', reading: 'kaka.eru', meaning: 'ôm' }, 1);
    expect(r.reading).toBe('かかえる');
    expect(r.readingDotted).toBe('かか.える');
    const k = normalizeRecord({ word: '抱える', reading: 'かか.える', meaning: 'ôm' }, 1);
    expect(k.readingDotted).toBe('かか.える');
  });

  it('normalizes jlpt strings and warns on junk', () => {
    expect(normalizeRecord({ word: 'a', meaning: 'b', jlpt: 'n3' }, 1).jlpt).toBe('N3');
    const bad = normalizeRecord({ word: 'a', meaning: 'b', jlpt: 'N9' }, 1);
    expect(bad.jlpt).toBeUndefined();
    expect(bad.status).toBe('warning');
  });

  it('keeps an invalid hanviet and warns', () => {
    const a = normalizeRecord({ word: '勉強', reading: 'べんきょう', meaning: 'x', hanviet: 'miễn cường' }, 1);
    expect(a.hanviet).toBe('miễn cường');
    expect(a.warnings.map((w) => w.code)).toContain('hanviet-invalid');
    const b = normalizeRecord({ word: 'ねこ', meaning: 'x', hanviet: 'MÈO' }, 1);
    expect(b.warnings.map((w) => w.code)).toContain('hanviet-invalid');
    const c = normalizeRecord({ word: '勉強', reading: 'べんきょう', meaning: 'x', hanviet: 'MIỄN' }, 1);
    expect(c.warnings.map((w) => w.code)).toEqual(['hanviet-count']);
    const d = normalizeRecord({ word: '勉強', reading: 'べんきょう', meaning: 'x', hanviet: 'N3' }, 1);
    expect(d.warnings.map((w) => w.code)).toContain('hanviet-invalid');
  });

  it('warns when a kanji word has no reading', () => {
    const r = normalizeRecord({ word: '猫', meaning: 'mèo' }, 1);
    expect(r.status).toBe('warning');
    expect(r.warnings[0]?.code).toBe('missing-reading');
  });

  it('reads a kanjiReadings record as a readings block, without a meaning', () => {
    const r = normalizeRecord({ kind: 'kanjiReadings', word: '抱', readings: ['かか.える', ' だ.く ', ''] }, 2);
    expect(r).toMatchObject({
      kind: 'kanjiReadings',
      word: '抱',
      readings: ['かか.える', 'だ.く'],
      reading: 'かかえる、だく',
      readingDotted: 'かか.える、だ.く',
      meaning: '',
      status: 'ok',
      warnings: [],
    });
    const plain = normalizeRecord({ kind: 'kanjiReadings', word: '日', readings: ['にち', 'ひ'], tags: 'N5' }, 3);
    expect(plain).toMatchObject({ reading: 'にち、ひ', readings: ['にち', 'ひ'], tags: ['N5'], status: 'ok' });
    expect(plain.readingDotted).toBeUndefined();
  });

  it('flags a kanjiReadings record without a single kanji as an error', () => {
    const r = normalizeRecord({ kind: 'kanjiReadings', word: '', readings: ['だ.く'] }, 1);
    expect(r.status).toBe('error');
    expect(r.warnings.map((w) => w.code)).toEqual(['block-no-kanji']);
  });
});

describe('canonicalField', () => {
  it('knows aliases and ignores inherited object members', () => {
    expect(canonicalField(' Kanji ')).toBe('word');
    expect(canonicalField('nghĩa')).toBe('meaning');
    for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      expect(canonicalField(key)).toBeUndefined();
    }
  });
});

describe('recomputeStatus', () => {
  it('clears the missing-meaning error once fixed', () => {
    const item = normalizeRecord({ word: 'ねこ', meaning: '' }, 4);
    expect(item.status).toBe('error');
    const fixed = recomputeStatus({ ...item, meaning: 'mèo' });
    expect(fixed.status).toBe('ok');
    expect(fixed.warnings).toEqual([]);
    expect(recomputeStatus({ ...fixed, word: '' }).status).toBe('error');
  });
});
