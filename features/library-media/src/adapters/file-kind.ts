import { optionalMediaFailure } from './optional-media.js';
import { extname } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import type { LibraryKind } from '../core/ports.js';
import { looksLikeSvg, svgMime } from './svg.js';

const byExtension: Readonly<Record<string, string>> = {
  '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv', '.tsv': 'text/tab-separated-values',
  '.vtt': 'text/vtt', '.srt': 'application/x-subrip',
  '.json': 'application/json', '.rtf': 'application/rtf', '.html': 'text/html',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.odt': 'application/vnd.oasis.opendocument.text', '.doc': 'application/msword',
  '.xls': 'application/vnd.ms-excel', '.ppt': 'application/vnd.ms-powerpoint',
  '.pages': 'application/vnd.apple.pages', '.numbers': 'application/vnd.apple.numbers',
};
const documents = new Set(['application/pdf', ...Object.values(byExtension)]);

function classify({ mime }: { mime: string }): LibraryKind {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (documents.has(mime)) return 'document';
  return 'other';
}

export async function identifyLibraryFile({ name, head }: { name: string; head: Uint8Array }) {
  const parsed = await fileTypeFromBuffer(head).catch(optionalMediaFailure);
  const fallback = byExtension[extname(name).toLowerCase()];
  // file-type does not sniff text formats, so an SVG would otherwise be stored as application/octet-stream.
  const detected = parsed?.mime ?? (looksLikeSvg(head) ? svgMime : undefined);
  const generic = detected === 'application/zip' || detected === 'application/x-cfb';
  const mime = (generic && fallback ? fallback : detected) ?? fallback ?? 'application/octet-stream';
  return { mime, kind: classify({ mime }) };
}
