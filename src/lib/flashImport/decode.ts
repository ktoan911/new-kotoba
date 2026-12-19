/**
 * The text of an imported file. UTF-8 first (a BOM is dropped); a file that is not valid UTF-8 is read as
 * Shift_JIS, which Excel on a Japanese Windows writes, so it does not turn into mojibake; UTF-16 by its BOM.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    // not UTF-8
  }
  try {
    return new TextDecoder('shift_jis').decode(bytes)
  } catch {
    return new TextDecoder('utf-8').decode(bytes)
  }
}
