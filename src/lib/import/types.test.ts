import { afterEach, describe, expect, it } from 'vitest';
import { normalizeRecord } from './normalizeJson';
import { recomputeStatus, registerValidator } from './types';
import type { ImportItem } from './types';

const base = (over: Partial<ImportItem> = {}): ImportItem => ({
  index: 3,
  source: '',
  kind: 'word',
  word: '猫',
  reading: 'ねこ',
  meaning: 'mèo',
  tags: [],
  examples: [],
  status: 'ok',
  warnings: [],
  ...over,
});

const undo: (() => void)[] = [];
afterEach(() => {
  while (undo.length > 0) undo.pop()?.();
});

describe('recomputeStatus', () => {
  it('does not require a meaning for kanjiReadings', () => {
    const r = recomputeStatus(
      base({ kind: 'kanjiReadings', word: '抱', reading: 'かかえる、だく', meaning: '' }),
    );
    expect(r.status).toBe('ok');
    expect(r.warnings).toEqual([]);
  });

  it('a readings block with no reading is an error, not a warning', () => {
    const empty = recomputeStatus(base({ kind: 'kanjiReadings', word: '抱', reading: '', meaning: '' }));
    expect(empty.status).toBe('error');
    expect(empty.warnings.map((x) => x.code)).toEqual(['block-no-readings']);
    const counted = recomputeStatus(
      base({ kind: 'kanjiReadings', word: '抱', reading: ' 、 ', meaning: '', expectedCount: 2 }),
    );
    expect(counted.status).toBe('error');
    expect(counted.warnings.map((x) => x.code)).toEqual(['block-no-readings']);
  });

  it('clears a reading warning once the user fixes the reading', () => {
    const bad = normalizeRecord({ word: '猫', reading: 'abc!', meaning: 'mèo' }, 3);
    expect(bad.status).toBe('warning');
    const fixed = recomputeStatus({ ...bad, reading: 'あ' });
    expect(fixed.warnings).toEqual([]);
    expect(fixed.status).toBe('ok');
  });

  it('clears jlpt-invalid once a jlpt is set, and hanviet warnings once fixed', () => {
    const bad = normalizeRecord(
      { word: '勉強', reading: 'べんきょう', meaning: 'x', jlpt: 'N9', hanviet: 'miễn' },
      1,
    );
    expect(bad.warnings.map((w) => w.code).sort()).toEqual(['hanviet-invalid', 'jlpt-invalid']);
    const fixed = recomputeStatus({ ...bad, jlpt: 'N5', hanviet: 'MIỄN CƯỜNG' });
    expect(fixed.status).toBe('ok');
  });

  it('keeps warnings whose code no validator owns', () => {
    const r = recomputeStatus(
      base({ warnings: [{ code: 'duplicate-in-file', message: 'trùng' }] }),
    );
    expect(r.status).toBe('warning');
    expect(r.warnings).toHaveLength(1);
  });

  it('reports a cleared meaning as an error with the Mục prefix', () => {
    const r = recomputeStatus(base({ meaning: '' }));
    expect(r.status).toBe('error');
    expect(r.warnings[0]?.message).toBe('Mục 3: thiếu nghĩa');
  });

  it('uses the Dòng prefix for line-origin items', () => {
    const r = recomputeStatus(base({ origin: 'line', meaning: '' }));
    expect(r.warnings[0]?.message).toBe('Dòng 3: thiếu nghĩa');
  });

  it('keeps error status for a registered error code and re-derives it', () => {
    let broken = true;
    undo.push(
      registerValidator({
        codes: ['block-no-kanji'],
        errorCodes: ['block-no-kanji'],
        run: () => (broken ? [{ code: 'block-no-kanji', message: 'Khối cách đọc chưa có chữ Hán' }] : []),
      }),
    );
    const r = recomputeStatus(base());
    expect(r.status).toBe('error');
    broken = false;
    expect(recomputeStatus(r).status).toBe('ok');
  });

  it('an unregistered error code is not sticky after unregistering', () => {
    const off = registerValidator({ codes: ['x'], errorCodes: ['x'], run: () => [] });
    off();
    expect(recomputeStatus(base({ warnings: [{ code: 'x', message: 'x' }] })).status).toBe('warning');
  });
});
