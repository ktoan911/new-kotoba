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
    ];
    const back = splitCards(exportTsv(cards), { face: 'tab', card: 'newline', swap: false });
    expect(back.map(({ front, back: b }) => ({ front, back: b }))).toEqual(cards);
  });
  it('a card with an empty back comes back joined to the card above (import reads it as a wrapped line)', () => {
    const tsv = exportTsv([{ front: '猫', back: 'ねこ' }, { front: 'f', back: '' }]);
    expect(splitCards(tsv, { face: 'tab', card: 'newline', swap: false })).toMatchObject([{ front: '猫', back: 'ねこ\nf' }]);
  });
});
