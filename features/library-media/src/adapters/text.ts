import { isSourceText } from '@difm/contracts';
import type { LibraryItem } from '../core/index.js';
import type { ReadWord } from '../core/index.js';
import type { LibraryFileStore } from '../core/index.js';
import { maxExcerptInputBytes, noFileExcerpt, supportsFileExcerpt, type FileExcerpt, type ReadFileExcerpt } from './file-reader.js';

const wordFormats = new Map([
  ['application/msword', 'doc'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'],
]);
const textMimes = new Set(['text/plain', 'text/markdown', 'text/csv', 'text/tab-separated-values',
  'text/vtt', 'application/x-subrip', 'application/json']);

export function wordDocumentFormat({ mime }: Pick<LibraryItem, 'mime'>) {
  return wordFormats.get(mime);
}

async function readDocumentExcerpt({ item, files, readExcerpt, maxChars, signal }: {
  item: LibraryItem; files: LibraryFileStore; readExcerpt: ReadFileExcerpt; maxChars: number; signal?: AbortSignal;
}) {
  if (item.size > maxExcerptInputBytes) return noFileExcerpt('Excerpt extraction supports documents up to 8 MiB.');
  const bytes = await files.read({ ...item, limit: item.size });
  return readExcerpt({ bytes, name: item.name, mime: item.mime, maxChars }, signal);
}

export async function readLibraryText({ item, files, readWord, readExcerpt, maxChars, signal }: {
  item: LibraryItem; files: LibraryFileStore; readWord?: ReadWord; readExcerpt: ReadFileExcerpt; maxChars: number; signal?: AbortSignal;
}): Promise<FileExcerpt | null> {
  signal?.throwIfAborted();
  if (supportsFileExcerpt(item.mime)) return readDocumentExcerpt({ item, files, readExcerpt, maxChars, signal });
  const format = wordDocumentFormat(item);
  if (format && readWord && item.size <= 8 * 1024 * 1024) {
    const bytes = await files.read({ ...item, limit: item.size });
    const text = await readWord({ bytes, format });
    return { text: text.slice(0, maxChars), truncated: text.length > maxChars };
  }
  if (!canDecodeText(item)) return null;
  return decodeTextFile({ item, files, maxChars });
}

async function decodeTextFile({ item, files, maxChars }: { item: LibraryItem; files: LibraryFileStore; maxChars: number }) {
  const bytes = await files.read({ ...item, limit: Math.min(item.size, maxChars * 4) });
  try {
    const truncated = bytes.length < item.size;
    const text = new TextDecoder(textEncoding(bytes), { fatal: true }).decode(bytes, { stream: truncated });
    if (/[\u0000-\u0008\u000e-\u001f]/u.test(text)) return null;
    return { text: text.slice(0, maxChars), truncated: truncated || text.length > maxChars };
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
}

// Spreadsheet and ad-report exports are often UTF-16, which a byte-order mark identifies.
function textEncoding(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  return 'utf-8';
}

function canDecodeText({ mime, name }: Pick<LibraryItem, 'mime' | 'name'>) {
  return textMimes.has(mime) || isSourceText(name) || mime === 'application/octet-stream' ||
    mime === 'application/xml' || (mime.startsWith('text/') && mime !== 'text/rtf');
}
