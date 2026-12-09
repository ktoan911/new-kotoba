import { describe, expect, it } from 'vitest';
import { parseCsv } from './parseCsv';

describe('parseCsv', () => {
  it('keeps commas inside quotes', () => {
    const r = parseCsv('word,reading,meaning\n"勉強","べんきょう","học tập, sự học"\n');
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ word: '勉強', reading: 'べんきょう', meaning: 'học tập, sự học', status: 'ok' });
  });

  it('guesses semicolon and tab delimiters, handles CRLF and BOM', () => {
    const semi = parseCsv('﻿kanji;kana;nghia\r\n猫;neko;mèo\r\n');
    expect(semi.items[0]).toMatchObject({ word: '猫', reading: 'ねこ', meaning: 'mèo' });
    const tab = parseCsv('word\treading\tmeaning\n猫\tねこ\tmèo, con mèo');
    expect(tab.items[0]?.meaning).toBe('mèo, con mèo');
  });

  it('supports escaped quotes and multi-line cells', () => {
    const r = parseCsv('word,meaning\nねこ,"a ""b""\nc"');
    expect(r.items[0]?.meaning).toBe('a "b" c');
  });

  it('numbers items from 1 and flags rows missing a meaning', () => {
    const r = parseCsv('word,reading,meaning\nねこ,,mèo\n\nいぬ,,');
    expect(r.items.map((i) => i.index)).toEqual([1, 2]);
    expect(r.items[1]?.status).toBe('error');
  });

  it('suggests free text when there is no header', () => {
    const r = parseCsv('予防,よぼう Phòng ngừa,đề phòng DƯ PHÒNG\n');
    expect(r.items).toEqual([]);
    expect(r.fatal).toContain('văn bản tự do');
  });

  it('reports an unterminated quote', () => {
    expect(parseCsv('word,meaning\nねこ,"mèo').fatal).toContain('ngoặc kép');
  });
});
