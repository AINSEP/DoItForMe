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
  const text = textMimes.has(item.mime) || (item.mime.startsWith('text/') && item.mime !== 'text/rtf') ||
    /\.(?:md|markdown|log|js|mjs|cjs|ts|jsx|tsx|py|rb|rs|go|java|kt|swift|c|cc|cpp|h|css|scss|sh|bash|sql|ya?ml|toml|ini|xml|jsonl)$/iu.test(item.name);
  if (!text) return null;
  const bytes = await files.read({ ...item, limit: Math.min(item.size, maxChars * 4) });
  try {
    const truncated = bytes.length < item.size;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: truncated });
    if (text.includes('\0')) return null;
    return { text: text.slice(0, maxChars), truncated: truncated || text.length > maxChars };
  } catch {
    return null;
  }
}
