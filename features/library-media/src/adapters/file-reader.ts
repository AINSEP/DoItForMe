import type { FileContent } from '@jini-ai/file-processor';

const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const formats = new Set([docx, 'application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
export const maxExcerptInputBytes = 8 * 1024 * 1024;

export type FileExcerptRequest = { bytes: Uint8Array; name: string; mime: string; maxChars: number };
export type FileExcerpt = { text: string; truncated: boolean; detail?: string; pageLimitReached?: boolean };
export type ReadFileExcerpt = (input: FileExcerptRequest, signal?: AbortSignal) => Promise<FileExcerpt>;

export function supportsFileExcerpt(mime: string) { return formats.has(mime); }

export function noFileExcerpt(detail: string): FileExcerpt {
  return { text: '', truncated: false, detail };
}

async function createReaders() {
  const [{ createFileReader }, { docxExtractor }, { pdfExtractor }, { xlsxExtractor }] = await Promise.all([
    import('@jini-ai/file-processor'), import('@jini-ai/file-processor/read/docx'),
    import('@jini-ai/file-processor/read/pdf'), import('@jini-ai/file-processor/read/xlsx'),
  ]);
  const roots = { roots: {} };
  const maxInputBytes = maxExcerptInputBytes;
  return {
    other: createFileReader(roots, { extractors: [pdfExtractor, xlsxExtractor], limits: { maxInputBytes, maxOutputBytes: 512 * 1024 } }),
    word: createFileReader(roots, { extractors: [docxExtractor], limits: {
      maxInputBytes, maxExpandedBytes: 48 * 1024 * 1024, maxLines: 480_000, maxOutputBytes: 3 * 1024 * 1024,
    } }),
  };
}

function toExcerpt(content: FileContent): FileExcerpt {
  if (content.kind === 'text') return { text: content.text, truncated: Boolean(content.nextCursor) };
  if (content.kind === 'pages') {
    const pageLimitReached = Boolean(content.nextCursor);
    return { text: content.pages.join('\n\n'), truncated: pageLimitReached, pageLimitReached };
  }
  if (content.kind !== 'workbook') return noFileExcerpt('This format does not provide an excerpt.');
  const text = content.sheets.map(({ name, header, rows }) =>
    [name, ...[header, ...rows].map((row) => row.join('\t'))].join('\n')).join('\n\n');
  const truncated = (content.totalSheets ?? 0) > content.sheets.length || content.sheets.some(({ nextCursor }) => Boolean(nextCursor));
  return { text, truncated };
}

/** Child-process entry point. The host passes bytes for a single authorized Library item, never a filesystem root. */
export async function extractFileExcerpt({ bytes, name, mime, maxChars }: FileExcerptRequest): Promise<FileExcerpt> {
  const { word, other } = await createReaders();
  const read = mime === docx ? word : other;
  const result = await read.read({ attachmentId: 'library-item' }, { attachments: {
    resolveAttachment: ({ maxBytes }) => bytes.byteLength <= maxBytes ? { bytes, name, mime } : undefined,
  } });
  if (!result.ok) return noFileExcerpt(result.message);
  if (result.mime !== mime) return noFileExcerpt('The file contents do not match the document format.');
  const excerpt = toExcerpt(result.content);
  return { ...excerpt, text: excerpt.text.slice(0, maxChars), truncated: excerpt.truncated || excerpt.text.length > maxChars };
}
