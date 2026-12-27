import { FileProcessingError } from '@jini-ai/file-processor';
import { readWordText } from '@jini-ai/file-processor/read/docx';
import yauzl from 'yauzl';

import { maxDocumentText } from '../core/document-port.js';

const unreadableLegacyWord = 'Could not read this .doc file. It may be damaged. Open it in Word, save it as .docx, then import that file.';

async function readLegacyWord(bytes: Buffer) {
  // The Library limit counts UTF-16 units, while the reader bounds UTF-8 bytes.
  const text = await readWordText({ bytes, format: 'doc', limits: { maxOutputBytes: maxDocumentText * 3 } }).catch((cause: unknown) => {
    // Size and time refusals keep their own wording; only an unreadable file gets this one.
    if (!(cause instanceof FileProcessingError) || cause.code !== 'denied') throw cause;
    throw new Error(unreadableLegacyWord, { cause });
  });
  if (text.length > maxDocumentText) throw new Error('Document too long.');
  return text;
}

export async function validateDocx({ bytes }: { bytes: Buffer }) {
  const zip = await yauzl.fromBufferPromise(bytes, { lazyEntries: true, autoClose: false });
  try {
    if (zip.entryCount > 2_000) throw new Error('This Word file contains too many parts.');
    let total = 0;
    for await (const entry of zip.eachEntry()) {
      total += entry.uncompressedSize;
      if (total > 48 * 1024 * 1024) throw new Error('This Word file expands beyond the supported size.');
    }
  } finally {
    zip.close();
  }
}

const unreadableWord = 'Could not read this Word file. Try saving a shorter copy as UTF-8 text.';

/** Jini reads the body in its own worker, with the same parser and character limit for .doc and .docx. */
async function readModernWord(bytes: Buffer) {
  const limits = { maxOutputBytes: maxDocumentText * 3 };
  const text = await readWordText({ bytes, format: 'docx', docxText: 'word-extractor', limits }).catch((cause: unknown) => {
    throw new Error(unreadableWord, { cause });
  });
  if (text.length > maxDocumentText) throw new Error('Document too long.');
  return text;
}

export async function readWord({ bytes, format }: { bytes: Buffer; format: string }) {
  if (format === 'doc') return readLegacyWord(bytes);
  await validateDocx({ bytes });
  return readModernWord(bytes);
}
