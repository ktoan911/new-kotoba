import { describe, expect, it } from 'vitest';
import { splitCards } from './split';
import { exportTsv } from './tsv';

describe('exportTsv', () => {
  it('leaves plain cells unquoted', () => {
    expect(exportTsv([{ front: '猫', back: 'ねこ' }])).toBe('猫\tねこ');
  });
  it('quotes cells with tab, newline or quote', () => {
    expect(exportTsv([{ front: 'a"b', back: 'c\nd' }, { front: 'x\ty', back: 'z' }])).toBe(
      '"a""b"\t"c\nd"\n"x\ty"\tz',
    );
  });
  it('round-trips through splitCards', () => {
    const cards = [
      { front: '猫', back: 'ねこ\ncon mèo' },
      { front: 'a"b', back: 'tab\there' },
      { front: '"quoted"', back: 'x;y, z' },
      { front: 'f', back: '' },
    ];
    const back = splitCards(exportTsv(cards), { face: 'tab', card: 'newline', swap: false });
    expect(back.map(({ front, back: b }) => ({ front, back: b }))).toEqual(cards);
  });
});
