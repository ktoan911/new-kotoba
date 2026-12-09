import { describe, expect, it } from 'vitest';
import { detectFormat } from './detectFormat';

const FREE = `かか.える
だ.く
( 3 cách đọc )
さんれつ,tham dự, tham gia
予防,よぼう Phòng ngừa,đề phòng DƯ PHÒNG`;

describe('detectFormat', () => {
  it('detects json by content and extension', () => {
    expect(detectFormat('[{"word":"a"}]')).toBe('json');
    expect(detectFormat('{"words":[]}')).toBe('json');
    expect(detectFormat('anything', 'x.JSON')).toBe('json');
    expect(detectFormat('﻿[')).toBe('json');
  });

  it('detects backup', () => {
    expect(detectFormat('{"app":"kotoba","kind":"backup","version":1}')).toBe('backup');
    expect(detectFormat('﻿{"app":"kotoba","kind":"backup"}')).toBe('backup');
    expect(detectFormat('{"app":"other","kind":"backup"}')).toBe('json');
  });

  it('detects csv by file name', () => {
    expect(detectFormat('word,meaning\na,b', 'a.csv')).toBe('csv');
  });

  it('falls back to free text', () => {
    expect(detectFormat(FREE)).toBe('freetext');
    expect(detectFormat(FREE, 'words.txt')).toBe('freetext');
  });
});
