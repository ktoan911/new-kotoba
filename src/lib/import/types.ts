import type { Note } from '../../db/types';

export type ItemStatus = 'ok' | 'warning' | 'error';

export interface ImportSuggestion {
  field: 'word' | 'reading' | 'hanviet';
  value: string;
  label: string;
}

export interface ImportWarning {
  code: string;
  message: string;
  suggestion?: ImportSuggestion;
}

export interface ImportItem {
  /** Số thứ tự mục (JSON/CSV) hoặc số dòng (văn bản). */
  index: number;
  lineEnd?: number;
  source: string;
  kind: 'word' | 'kanjiReadings';
  word: string;
  reading: string;
  readingDotted?: string;
  meaning: string;
  hanviet?: string;
  pos?: string;
  jlpt?: Note['jlpt'];
  tags: string[];
  examples: Note['examples'];
  mnemonic?: string;
  deck?: string;
  /** Chỉ kanjiReadings, bản có dấu chấm. */
  readings?: string[];
  expectedCount?: number;
  status: ItemStatus;
  warnings: ImportWarning[];
}

export interface ParseResult {
  items: ImportItem[];
  fatal?: string;
  fileDeck?: string;
}

/**
 * Chạy lại kiểm tra cơ bản sau khi người dùng sửa ô: thiếu từ/nghĩa → error,
 * còn cảnh báo → warning, còn lại ok. Cảnh báo thiếu từ/nghĩa đã được sửa thì bỏ.
 */
export function recomputeStatus(item: ImportItem): ImportItem {
  const missingWord = item.word.trim() === '';
  const missingMeaning = item.meaning.trim() === '';
  const warnings = item.warnings.filter(
    (w) =>
      !(w.code === 'missing-word' && !missingWord) &&
      !(w.code === 'missing-meaning' && !missingMeaning),
  );
  const has = (code: string) => warnings.some((w) => w.code === code);
  if (missingWord && !has('missing-word')) {
    warnings.unshift({ code: 'missing-word', message: `Mục ${item.index}: thiếu từ` });
  }
  if (missingMeaning && !has('missing-meaning')) {
    warnings.push({ code: 'missing-meaning', message: `Mục ${item.index}: thiếu nghĩa` });
  }
  const status: ItemStatus =
    missingWord || missingMeaning ? 'error' : warnings.length > 0 ? 'warning' : 'ok';
  return { ...item, warnings, status };
}
