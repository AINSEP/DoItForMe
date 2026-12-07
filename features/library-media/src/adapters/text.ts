import { isSourceText } from '@difm/contracts';
import type { LibraryItem } from '../core/index.js';
import type { ReadWord } from '../core/index.js';
import type { LibraryFileStore } from '../core/index.js';
import { readFileExcerpt, supportsFileExcerpt } from './file-reader.js';

const wordFormats = new Map([
  ['application/msword', 'doc'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'],
]);
const textMimes = new Set(['text/plain', 'text/markdown', 'text/csv', 'text/tab-separated-values',
  'text/vtt', 'application/x-subrip', 'application/json']);

export function wordDocumentFormat({ mime }: Pick<LibraryItem, 'mime'>) {
  return wordFormats.get(mime);
}

export async function readLibraryText({ item, files, readWord, maxChars, signal }: {
  item: LibraryItem; files: LibraryFileStore; readWord?: ReadWord; maxChars: number; signal?: AbortSignal;
}) {
  if (supportsFileExcerpt(item)) return readFileExcerpt({ item, files, maxChars, signal });
  const format = wordDocumentFormat(item);
  if (format && readWord && item.size <= 8 * 1024 * 1024) {
    const bytes = await files.read({ ...item, limit: item.size });
    const text = await readWord({ bytes, format });
    return { text: text.slice(0, maxChars), truncated: text.length > maxChars };
  }
  if (!canDecodeText(item)) return null;
  const bytes = await files.read({ ...item, limit: Math.min(item.size, maxChars * 4) });
  try {
    const truncated = bytes.length < item.size;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: truncated });
    if (/[\u0000-\u0008\u000e-\u001f]/u.test(text)) return null;
    return { text: text.slice(0, maxChars), truncated: truncated || text.length > maxChars };
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
}

function canDecodeText({ mime, name }: Pick<LibraryItem, 'mime' | 'name'>) {
  return textMimes.has(mime) || isSourceText(name) || mime === 'application/octet-stream' ||
    mime === 'application/xml' || (mime.startsWith('text/') && mime !== 'text/rtf');
}
