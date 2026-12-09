import { stripBom } from './normalizeJson';

function isBackup(text: string): boolean {
  if (!text.startsWith('{')) return false;
  try {
    const o = JSON.parse(text) as { app?: unknown; kind?: unknown } | null;
    return o?.app === 'kotoba' && o.kind === 'backup';
  } catch {
    return false;
  }
}

export function detectFormat(
  text: string,
  fileName?: string,
): 'json' | 'csv' | 'freetext' | 'backup' {
  const body = stripBom(text).trimStart();
  const name = fileName?.toLowerCase() ?? '';
  if (isBackup(body)) return 'backup';
  if (name.endsWith('.json') || body.startsWith('[') || body.startsWith('{')) return 'json';
  if (name.endsWith('.csv')) return 'csv';
  return 'freetext';
}
