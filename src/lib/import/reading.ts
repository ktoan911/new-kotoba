import { isKanaString } from '../kana/detect';
import { normalizeKanaAnswer } from '../kana/normalize';

const ROMAJI = /^[A-Za-z][A-Za-z\s'.-]*$/;

/**
 * Reading rules of §4, shared by import and the note form so both store the same `word + reading` key:
 * a romaji reading becomes hiragana (dots kept), a kana-only word with no reading reads as itself, and a
 * dotted kana reading keeps the dots in `readingDotted` and drops them from `reading` (§4 rule 6).
 * Expects trimmed input.
 */
export function normalizeReadingField(word: string, input: string): { reading: string; readingDotted?: string } {
  let reading = input;
  if (reading !== '' && ROMAJI.test(reading)) {
    reading = reading
      .split('.')
      .map((part) => normalizeKanaAnswer(part))
      .join('.');
  }
  if (reading === '' && word !== '' && isKanaString(word)) reading = word;
  if (isKanaString(reading, { allowDot: true }) && reading.includes('.')) {
    return { reading: reading.replace(/\./g, ''), readingDotted: reading };
  }
  return { reading };
}
