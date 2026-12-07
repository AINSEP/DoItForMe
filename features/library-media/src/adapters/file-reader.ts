import { ToolInputError } from '@jini-ai/core';
import { createFileReader, type FileContent } from '@jini-ai/file-processor';
import { docxExtractor } from '@jini-ai/file-processor/read/docx';
import { pdfExtractor } from '@jini-ai/file-processor/read/pdf';
import { xlsxExtractor } from '@jini-ai/file-processor/read/xlsx';
import type { LibraryFileStore, LibraryItem } from '../core/index.js';

const maxInputBytes = 8 * 1024 * 1024;
const extractors = [pdfExtractor, xlsxExtractor];
const formats = new Set([...extractors, docxExtractor].flatMap(({ types }) => types));
const reader = createFileReader({ roots: {} }, { extractors, limits: { maxInputBytes, maxOutputBytes: 512 * 1024 } });
const wordReader = createFileReader({ roots: {} }, { extractors: [docxExtractor], limits: {
  maxInputBytes, maxExpandedBytes: 48 * 1024 * 1024, maxLines: 480_000, maxOutputBytes: 3 * 1024 * 1024,
} });

export function supportsFileExcerpt({ mime }: Pick<LibraryItem, 'mime'>) { return formats.has(mime); }

function toExcerpt(content: FileContent): { text: string; truncated: boolean } | null {
  if (content.kind === 'text') return { text: content.text, truncated: Boolean(content.nextCursor) };
  if (content.kind === 'pages') return { text: content.pages.join('\n\n'), truncated: Boolean(content.nextCursor) };
  if (content.kind !== 'workbook') return null;
  const text = content.sheets.map(({ name, header, rows }) =>
    [name, ...[header, ...rows].map((row) => row.join('\t'))].join('\n')).join('\n\n');
  const truncated = (content.totalSheets ?? 0) > content.sheets.length || content.sheets.some(({ nextCursor }) => Boolean(nextCursor));
  return { text, truncated };
}

/** The caller has already resolved Library visibility. Jini gets only that item, never a filesystem root. */
export async function readFileExcerpt({ item, files, maxChars, signal }: {
  item: LibraryItem; files: LibraryFileStore; maxChars: number; signal?: AbortSignal;
}) {
  if (item.size > maxInputBytes) return null;
  const read = docxExtractor.types.includes(item.mime) ? wordReader : reader;
  const result = await read.read({ attachmentId: item.id }, { signal, attachments: {
    resolveAttachment: async ({ id, maxBytes }) => id === item.id && item.size <= maxBytes
      ? { bytes: await files.read({ ...item, limit: item.size }), name: item.name, mime: item.mime } : undefined,
  } });
  if (!result.ok) throw new ToolInputError({ message: result.message });
  if (result.mime !== item.mime) throw new ToolInputError({ message: 'The file contents do not match the document format.' });
  const excerpt = toExcerpt(result.content);
  return excerpt && { text: excerpt.text.slice(0, maxChars), truncated: excerpt.truncated || excerpt.text.length > maxChars };
}
