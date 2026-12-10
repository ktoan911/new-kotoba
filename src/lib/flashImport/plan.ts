import { normalizeFace } from './split';
import type { RawCard } from './split';

export interface ExistingNote {
  id: string;
  deckId: string;
  front: string;
  back: string;
}
export type PlanStatus = 'new' | 'update' | 'duplicate' | 'missing';
export interface PlanRow extends RawCard {
  status: PlanStatus;
  noteId?: string;
}

/**
 * Only notes of `deckId` count. duplicate: same front and back. update: back differs, and exactly
 * one existing note and exactly one batch row share the front. Otherwise new (homographs coexist).
 */
export function planImport(rows: RawCard[], existing: ExistingNote[], deckId: string): PlanRow[] {
  const inDeck = new Map<string, ExistingNote[]>();
  for (const n of existing) {
    if (n.deckId !== deckId) continue;
    const front = normalizeFace(n.front);
    inDeck.set(front, [...(inDeck.get(front) ?? []), n]);
  }
  const batchCount = new Map<string, number>();
  for (const r of rows) {
    const front = normalizeFace(r.front);
    if (front === '' || normalizeFace(r.back) === '') continue;
    batchCount.set(front, (batchCount.get(front) ?? 0) + 1);
  }
  return rows.map((r): PlanRow => {
    const front = normalizeFace(r.front);
    const back = normalizeFace(r.back);
    if (front === '' || back === '') return { ...r, status: 'missing' };
    const same = inDeck.get(front) ?? [];
    if (same.some((n) => normalizeFace(n.back) === back)) return { ...r, status: 'duplicate' };
    const only = same[0];
    if (same.length === 1 && only !== undefined && batchCount.get(front) === 1) {
      return { ...r, status: 'update', noteId: only.id };
    }
    return { ...r, status: 'new' };
  });
}
