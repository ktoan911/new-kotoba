import { describe, expect, it } from 'vitest';
import { planImport } from './plan';
import type { ExistingNote } from './plan';
import type { RawCard } from './split';

const row = (front: string, back: string, line = 1): RawCard => ({ line, source: `${front}\t${back}`, front, back });
const note = (id: string, front: string, back: string, deckId = 'd1'): ExistingNote => ({ id, deckId, front, back });

describe('planImport', () => {
  it('duplicate: same deck, front and back', () => {
    expect(planImport([row('辛い', 'cay')], [note('n1', '辛い', 'cay')], 'd1')[0]?.status).toBe('duplicate');
  });
  it('update: one note and one row, back differs', () => {
    const [r] = planImport([row('辛い', 'khổ')], [note('n1', '辛い', 'cay')], 'd1');
    expect(r).toMatchObject({ status: 'update', noteId: 'n1' });
  });
  it('two existing notes with the front: new', () => {
    const ex = [note('n1', '辛い', 'cay'), note('n2', '辛い', 'khổ')];
    expect(planImport([row('辛い', 'khác')], ex, 'd1')[0]?.status).toBe('new');
  });
  it('two batch rows with the front: both new', () => {
    const rows = planImport([row('辛い', 'a'), row('辛い', 'b', 2)], [note('n1', '辛い', 'cay')], 'd1');
    expect(rows.map((r) => r.status)).toEqual(['new', 'new']);
  });
  it('duplicate wins when one of two existing notes matches', () => {
    const ex = [note('n1', '辛い', 'cay'), note('n2', '辛い', 'khổ')];
    expect(planImport([row('辛い', 'cay')], ex, 'd1')[0]?.status).toBe('duplicate');
  });
  it('same front in another deck: new', () => {
    expect(planImport([row('辛い', 'khổ')], [note('n1', '辛い', 'cay', 'd2')], 'd1')[0]?.status).toBe('new');
  });
  it('empty face: missing', () => {
    expect(planImport([row('', 'x'), row('x', ' '), row('', '')], [], 'd1').map((r) => r.status)).toEqual([
      'missing',
      'missing',
      'missing',
    ]);
  });
  it('compares with normalizeFace', () => {
    const ex = [note('n1', ' ăn\r\nx ', 'b')];
    const r = planImport([row('ăn'.normalize('NFD') + '\nx', 'b')], ex, 'd1');
    expect(r[0]?.status).toBe('duplicate');
  });
  it('ignores zero-width characters copied from the web', () => {
    const r = planImport([row('駅\u200B', 'え\uFEFFき')], [note('n1', '駅', 'えき')], 'd1');
    expect(r[0]?.status).toBe('duplicate');
  });
  it('keeps RawCard fields', () => {
    expect(planImport([row('a', 'b', 7)], [], 'd1')[0]).toEqual({ line: 7, source: 'a\tb', front: 'a', back: 'b', status: 'new' });
  });
});
