import { describe, expect, it } from 'vitest';
import { detectFaceSep, normalizeFace, splitCards, unclosedQuoteLine } from './split';

const tab = { face: 'tab', card: 'newline', swap: false } as const;
const fb = (cards: { front: string; back: string }[]) => cards.map((c) => [c.front, c.back]);

describe('splitCards', () => {
  it('tab: two cells', () => {
    expect(splitCards('猫\tねこ', tab)).toMatchObject([{ front: '猫', back: 'ねこ', line: 1, source: '猫\tねこ' }]);
  });
  it('tab: extra cells join with newline', () => {
    expect(splitCards('猫\tねこ\tcon mèo', tab)[0]?.back).toBe('ねこ\ncon mèo');
  });
  it('tab: quoted multi-line cell', () => {
    expect(fb(splitCards('"a"\t"b\nc"', tab))).toEqual([['a', 'b\nc']]);
  });
  it('tab: doubled quote', () => {
    expect(fb(splitCards('"x""y"\tz', tab))).toEqual([['x"y', 'z']]);
  });
  it('comma: rest kept verbatim', () => {
    expect(fb(splitCards('食べる,ăn, uống', { ...tab, face: 'comma' }))).toEqual([['食べる', 'ăn, uống']]);
  });
  it('comma: quoted first cell', () => {
    expect(fb(splitCards('"a,b",c', { ...tab, face: 'comma' }))).toEqual([['a,b', 'c']]);
  });
  it('dash splits at first " - "', () => {
    expect(fb(splitCards('犬 - con chó - vật nuôi', { ...tab, face: 'dash' }))).toEqual([['犬', 'con chó - vật nuôi']]);
  });
  it('custom face separator is literal, first occurrence', () => {
    expect(fb(splitCards('水=nước=x', { ...tab, face: { custom: '=' } }))).toEqual([['水', 'nước=x']]);
  });
  it('semicolon and custom card separators', () => {
    expect(fb(splitCards('a\tb;c\td', { ...tab, card: 'semicolon' }))).toEqual([['a', 'b'], ['c', 'd']]);
    expect(fb(splitCards('a\tb||c\td', { ...tab, card: { custom: '||' } }))).toEqual([['a', 'b'], ['c', 'd']]);
  });
  it('custom card separator "\\n" is the two literal characters', () => {
    expect(fb(splitCards('a\tb\\nc\td', { ...tab, card: { custom: '\\n' } }))).toEqual([['a', 'b'], ['c', 'd']]);
    expect(splitCards('a\tb\nc\td', { ...tab, card: { custom: '\\n' } })).toHaveLength(1);
  });
  it('quotes protect the card separator', () => {
    expect(fb(splitCards('"a;b"\tc;d\te', { ...tab, card: 'semicolon' }))).toEqual([['a;b', 'c'], ['d', 'e']]);
  });
  it('skips blank lines, strips BOM, handles CRLF', () => {
    const lf = splitCards('a\tb\n\n\nc\td', tab);
    expect(splitCards('﻿a\tb\r\n\r\n\r\nc\td', tab)).toEqual(lf);
    expect(fb(lf)).toEqual([['a', 'b'], ['c', 'd']]);
  });
  it('no separator gives empty back', () => {
    expect(fb(splitCards('猫', tab))).toEqual([['猫', '']]);
  });
  it('swap exchanges faces', () => {
    expect(fb(splitCards('猫\tねこ', { ...tab, swap: true }))).toEqual([['ねこ', '猫']]);
  });
  it('NFD equals NFC', () => {
    const nfd = 'ăn'.normalize('NFD');
    expect(nfd).not.toBe('ăn');
    expect(splitCards(`${nfd}\tx`, tab)[0]?.front).toBe('ăn');
    expect(normalizeFace(` ${nfd}\r\n `)).toBe('ăn');
  });
  it('line numbers count blank lines and quoted multi-line cells', () => {
    const rows = splitCards('a\tb\n\n"c\nd"\te\nf\tg', tab);
    expect(rows.map((r) => r.line)).toEqual([1, 3, 5]);
    expect(rows[1]?.source).toBe('"c\nd"\te');
  });
  it('line numbers with a custom separator point at the first visible character', () => {
    const rows = splitCards('a\tb;\nc\td', { ...tab, card: 'semicolon' });
    expect(rows.map((r) => r.line)).toEqual([1, 2]);
  });
  it('unclosed quote swallows the rest as one card', () => {
    expect(splitCards('"a\tb\nc\td', tab)).toHaveLength(1);
  });
  it('empty custom card separator yields one card', () => {
    expect(splitCards('a\tb\nc\td', { ...tab, card: { custom: '' } })).toHaveLength(1);
  });
});

describe('detectFaceSep', () => {
  it('detects tab, dash, comma', () => {
    expect(detectFaceSep('a\tb\nc\td')).toBe('tab');
    expect(detectFaceSep('a - b\nc - d')).toBe('dash');
    expect(detectFaceSep('a,b\nc,d')).toBe('comma');
  });
  it('prefers tab over comma when both present', () => {
    expect(detectFaceSep('a\tb, c\nd\te, f')).toBe('tab');
  });
  it('needs 80% agreement, else tab', () => {
    expect(detectFaceSep('a,b\nc,d\ne\nf\ng')).toBe('tab');
    expect(detectFaceSep('a,b\nc,d\ne,f\ng,h\ni')).toBe('comma');
  });
  it('never detects semicolon', () => {
    expect(detectFaceSep('a;b\nc;d')).toBe('tab');
  });
  it('ignores blank lines and BOM', () => {
    expect(detectFaceSep('﻿a,b\n\n\nc,d\n')).toBe('comma');
    expect(detectFaceSep('')).toBe('tab');
  });
});

describe('unclosedQuoteLine', () => {
  it('finds the card an unclosed quote ran on', () => {
    const text = '猫\tねこ\n"犬\tいぬ\n鳥\tとり\n魚\tさかな';
    const cards = splitCards(text, tab);
    expect(cards).toHaveLength(2);
    expect(unclosedQuoteLine(cards, 'tab')).toBe(2);
  });
  it('a closed multi-line cell and doubled quotes are fine', () => {
    expect(unclosedQuoteLine(splitCards('"a"\t"b\nc"\n"x""y"\tz', tab), 'tab')).toBeUndefined();
  });
  it('only Tab and comma faces read quotes', () => {
    expect(unclosedQuoteLine(splitCards('"a - b\nc - d', { ...tab, face: 'dash' }), 'dash')).toBeUndefined();
  });
});
