import { open } from 'node:fs/promises';
import path from 'node:path';
import type { BrowserWindow, Dialog } from 'electron';
import { bindWordReader, type WordProcess } from './word.ts';

const maxImportBytes = 8 * 1024 * 1024;
const textFormats = ['txt', 'md', 'vtt', 'srt', 'doc', 'docx'];
const imageFormats = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
export const maxDocumentText = 480_000;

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

export type ImportedDocument = { title: string; format: string } & ({ text: string } | { bytes: Uint8Array });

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

export function bindDocumentImport({ dialog, window, word }: {
  dialog: Pick<Dialog, 'showOpenDialog'>; window: () => BrowserWindow | undefined; word: WordProcess;
}) {
  const extractWord = bindWordReader({ process: word });
  let busy = false;
  return async () => {
    const owner = window();
    if (!owner) throw new Error('The library window is unavailable.');
    if (busy) throw new Error('A Library import is in progress.');
    busy = true;
    try {
      const result = await dialog.showOpenDialog(owner, { title: 'Import into Library', properties: ['openFile'],
        filters: [{ name: 'Documents and images', extensions: [...textFormats, ...imageFormats] }] });
      const [file] = result.filePaths;
      return result.canceled || !file ? null : await unpack({ file, extractWord });
    } finally { busy = false; }
  };
}
