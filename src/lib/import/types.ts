import type { Note } from '../../db/types';
import { hasKanji, isKanaString } from '../kana/detect';
import { hanVietSyllables, isValidHanViet, kanjiCount } from './hanviet';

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
  /** 'record' (mặc định): mục JSON/CSV, thông báo ghi "Mục N"; 'line': dòng văn bản, ghi "Dòng N". */
  origin?: 'record' | 'line';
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

/** Nhãn vị trí dùng đầu thông báo: "Mục 3" hoặc "Dòng 3". */
export function itemLabel(item: ImportItem): string {
  return `${item.origin === 'line' ? 'Dòng' : 'Mục'} ${item.index}`;
}

/**
 * Một bộ kiểm tra sở hữu các mã cảnh báo trong `codes`: mỗi lần `recomputeStatus`
 * chạy, mọi cảnh báo mang mã đó bị bỏ và thay bằng kết quả `run` (đọc được cả
 * `item.warnings` cũ cho các mã không suy ra được từ trường). `errorCodes` là
 * các mã làm mục thành `error`.
 */
export interface Validator {
  codes: readonly string[];
  errorCodes?: readonly string[];
  run(item: ImportItem): ImportWarning[];
}

const validators: Validator[] = [];

/** Đăng ký bộ kiểm tra; trả hàm gỡ đăng ký. */
export function registerValidator(v: Validator): () => void {
  validators.push(v);
  return () => {
    const i = validators.indexOf(v);
    if (i >= 0) validators.splice(i, 1);
  };
}

const w = (item: ImportItem, code: string, message: string): ImportWarning => ({
  code,
  message: `${itemLabel(item)}: ${message}`,
});

// Khối cách đọc thiếu chữ Hán do `block-no-kanji` báo.
registerValidator({
  codes: ['missing-word'],
  errorCodes: ['missing-word'],
  run: (it) =>
    it.kind === 'word' && it.word.trim() === '' ? [w(it, 'missing-word', 'thiếu từ')] : [],
});

registerValidator({
  codes: ['missing-meaning'],
  errorCodes: ['missing-meaning'],
  run: (it) =>
    it.kind === 'word' && it.meaning.trim() === '' ? [w(it, 'missing-meaning', 'thiếu nghĩa')] : [],
});

registerValidator({
  codes: ['missing-reading', 'reading-not-kana'],
  run: (it) => {
    if (it.reading !== '') {
      if (it.kind === 'word' && !isKanaString(it.reading, { allowDot: true })) {
        return [w(it, 'reading-not-kana', `cách đọc "${it.reading}" chưa phải kana`)];
      }
      return [];
    }
    // A readings block without readings is the `block-no-readings` error instead.
    return it.kind === 'word' && it.word.trim() !== '' ? [w(it, 'missing-reading', 'chưa có cách đọc')] : [];
  },
});

registerValidator({
  codes: ['hanviet-invalid', 'hanviet-count'],
  run: (it) => {
    const hv = it.hanviet?.trim() ?? '';
    if (hv === '') return [];
    if (!hasKanji(it.word) || !isValidHanViet(hv)) {
      return [
        w(it, 'hanviet-invalid', `Hán Việt "${hv}" không hợp lệ (cần âm tiết viết hoa, từ có chữ Hán)`),
      ];
    }
    return hanVietSyllables(hv).length !== kanjiCount(it.word)
      ? [w(it, 'hanviet-count', 'số âm tiết Hán Việt khác số chữ Hán')]
      : [];
  },
});

// Giá trị JLPT sai bị bỏ khi chuẩn hóa nên không suy ra lại được: cảnh báo giữ đến khi có jlpt hợp lệ.
registerValidator({
  codes: ['jlpt-invalid'],
  run: (it) => (it.jlpt === undefined ? it.warnings.filter((x) => x.code === 'jlpt-invalid') : []),
});

// Bản ghi không phải object: giữ đến khi người dùng nhập từ hoặc nghĩa.
registerValidator({
  codes: ['invalid-record'],
  run: (it) =>
    it.word.trim() === '' && it.meaning.trim() === ''
      ? it.warnings.filter((x) => x.code === 'invalid-record')
      : [],
});

/** Các cách đọc sẽ được ghi, cùng luật với `addNote`: `readingDotted ?? reading` tách theo `、`. */
function savedReadings(it: ImportItem): string[] {
  return (it.readingDotted ?? it.reading)
    .split('、')
    .map((r) => r.trim())
    .filter((r) => r !== '');
}

// Khối cách đọc (văn bản tự do hoặc bản ghi JSON `kind: "kanjiReadings"`).
registerValidator({
  codes: ['block-no-kanji', 'block-no-readings', 'block-missing-readings'],
  errorCodes: ['block-no-kanji', 'block-no-readings'],
  run: (it) => {
    if (it.kind !== 'kanjiReadings') return [];
    const out: ImportWarning[] = [];
    const word = it.word.trim();
    if (!hasKanji(word)) {
      out.push(w(it, 'block-no-kanji', 'khối cách đọc chưa có chữ Hán, hãy gõ chữ vào ô Từ'));
    } else if ([...word].length !== 1) {
      out.push(w(it, 'block-no-kanji', 'khối cách đọc chỉ gắn với đúng một chữ Hán'));
    }
    const n = savedReadings(it).length;
    // Without a reading the card could never be answered.
    if (n === 0) {
      out.push(w(it, 'block-no-readings', 'khối cách đọc chưa có cách đọc nào, hãy gõ vào ô Cách đọc'));
    } else if (it.expectedCount !== undefined && n < it.expectedCount) {
      out.push(w(it, 'block-missing-readings', `ghi chú nói ${it.expectedCount} cách đọc nhưng chỉ có ${n}`));
    }
    return out;
  },
});

/**
 * Chạy lại kiểm tra sau khi người dùng sửa ô (TK §8.6): suy lại mọi cảnh báo
 * thuộc bộ kiểm tra đã đăng ký từ các trường hiện tại, giữ nguyên cảnh báo mã
 * lạ (vd. `duplicate-in-file`). Có mã lỗi → error; còn cảnh báo → warning; không → ok.
 */
export function recomputeStatus(item: ImportItem): ImportItem {
  const owned = new Set(validators.flatMap((v) => v.codes));
  const errorCodes = new Set(validators.flatMap((v) => v.errorCodes ?? []));
  const warnings = [
    ...validators.flatMap((v) => v.run(item)),
    ...item.warnings.filter((x) => !owned.has(x.code)),
  ];
  const status: ItemStatus = warnings.some((x) => errorCodes.has(x.code))
    ? 'error'
    : warnings.length > 0
      ? 'warning'
      : 'ok';
  return { ...item, warnings, status };
}
