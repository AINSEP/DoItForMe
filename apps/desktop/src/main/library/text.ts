import { isSourceText } from '../../features/files/contracts/index.ts';
import type { LibraryItem } from '@difm/library';
import type { bindWordReader } from '../notes/adapters/word.ts';
import type { LibraryFileStore } from './files.ts';

const wordFormats = new Map([
  ['application/msword', 'doc'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'],
]);
const textMimes = new Set(['text/plain', 'text/markdown', 'text/csv', 'text/tab-separated-values',
  'text/vtt', 'application/x-subrip', 'application/json']);

export function wordDocumentFormat({ mime }: Pick<LibraryItem, 'mime'>) {
  return wordFormats.get(mime);
}

export async function readLibraryText({ item, files, readWord, maxChars }: {
  item: LibraryItem; files: LibraryFileStore; readWord?: ReturnType<typeof bindWordReader>; maxChars: number;
}) {
  const format = wordDocumentFormat(item);
  if (format && readWord && item.size <= 8 * 1024 * 1024) {
    const bytes = await files.read({ ...item, limit: item.size });
    const text = await readWord({ bytes: Buffer.from(bytes), format });
    return { text: text.slice(0, maxChars), truncated: text.length > maxChars };
  }
  if (!canDecodeText(item)) return null;
  const bytes = await files.read({ ...item, limit: Math.min(item.size, maxChars * 4) });
  try {
    const truncated = bytes.length < item.size;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: truncated });
    if (/[\u0000-\u0008\u000e-\u001f]/u.test(text)) return null;
    return { text: text.slice(0, maxChars), truncated: truncated || text.length > maxChars };
  } catch {
    return null;
  }
}

function canDecodeText({ mime, name }: Pick<LibraryItem, 'mime' | 'name'>) {
  return textMimes.has(mime) || isSourceText(name) || mime === 'application/octet-stream' ||
    mime === 'application/xml' || (mime.startsWith('text/') && mime !== 'text/rtf');
}
