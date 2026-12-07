import { open } from 'node:fs/promises';
import path from 'node:path';
import type { ImportedDocument } from '../core/document-port.js';
import { maxDocumentText } from '../core/document-port.js';
import type { bindWordReader } from './word.ts';

const maxImportBytes = 8 * 1024 * 1024;
const textFormats = ['txt', 'md', 'vtt', 'srt', 'doc', 'docx'];
const imageFormats = ['png', 'jpg', 'jpeg', 'webp', 'gif'];


async function boundedFile({ file }: { file: string }) {
  const handle = await open(file, 'r');
  try {
    const info = await handle.stat();
    const { size } = info;
    if (!info.isFile() || !size || size > maxImportBytes) throw new Error('Choose a file from 1 byte up to 8 MiB.');
    const bytes = Buffer.alloc(size + 1);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== size) throw new Error('The file changed while reading. Choose it again.');
    return bytes.subarray(0, size);
  } finally {
    await handle.close();
  }
}

async function unpack({ file, extractWord }: { file: string; extractWord: ReturnType<typeof bindWordReader> }): Promise<ImportedDocument> {
  const title = path.basename(file).slice(0, 240);
  const format = path.extname(file).slice(1).toLowerCase();
  const bytes = await boundedFile({ file });
  if (imageFormats.includes(format)) return { title, format, bytes };
  if (!textFormats.includes(format)) throw new Error('Choose a supported document, transcript, or image.');
  const body = ['doc', 'docx'].includes(format) ? await extractWord({ bytes, format }) : new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const text = body.trim();
  if (!text || text.length > maxDocumentText || text.includes('\u0000')) {
    throw new Error('Choose a document with up to 480,000 characters of readable text.');
  }
  return { title, format, text };
}

export function bindDocumentImport({ pick, extractWord }: {
  pick: (extensions: string[]) => Promise<string | undefined>; extractWord: ReturnType<typeof bindWordReader>;
}) {
  let busy = false;
  return async () => {
    if (busy) throw new Error('A Library import is in progress.');
    busy = true;
    try {
      const file = await pick([...textFormats, ...imageFormats]);
      return file ? await unpack({ file, extractWord }) : null;
    } finally { busy = false; }
  };
}
