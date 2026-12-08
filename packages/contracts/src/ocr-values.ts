import type { ScanColumn } from './ocr.js';

function readNumber(raw: string) {
  const input = raw.replace(/^\((.+)\)$/u, '-$1').replace(/^(?<sign>[+-]?)\p{Sc}\s*/u, '$<sign>');
  if (!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)$/u.test(input)) return null;
  const plain = input.replaceAll(',', '');
  const digits = plain.replace(/[^0-9]/gu, '').replace(/^0+|0+$/gu, '');
  const value = Number(plain);
  return Number.isFinite(value) && digits.length <= 15 ? value : null;
}

function readDate(raw: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(raw)) return null;
  const value = new Date(raw + 'T00:00:00Z');
  return Number.isFinite(value.getTime()) && value.toISOString().startsWith(raw) ? value : null;
}

export function readExtractValue({ raw, type }: { raw: string; type: ScanColumn['type'] }): string | number | boolean | Date | null {
  const value = raw.trim();
  if (!value) return null;
  switch (type) {
    case 'text': return value;
    case 'number': return readNumber(value);
    case 'date': return readDate(value);
    case 'boolean':
      if (/^(true|yes|1)$/iu.test(value)) return true;
      if (/^(false|no|0)$/iu.test(value)) return false;
      return null;
  }
}
