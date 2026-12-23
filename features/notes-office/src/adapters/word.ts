import { FileProcessingError } from '@jini-ai/file-processor';
import { readWordText } from '@jini-ai/file-processor/read/docx';
import yauzl from 'yauzl';

import { maxDocumentText } from '../core/document-port.js';
import type { WordProcess } from '../core/word-process.js';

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

export function bindWordReader({ process, worker }: { process: WordProcess; worker: string }) {
  return async ({ bytes, format }: { bytes: Buffer; format: string }) => {
    if (format === 'doc') return readLegacyWord(bytes);
    await validateDocx({ bytes });
    return runWordProcess({ process, bytes, worker });
  };
}

function runWordProcess({ bytes, process, worker }: { bytes: Buffer; process: WordProcess; worker: string }) {
  return new Promise<string>((resolve, reject) => {
    const child = process.fork(worker, [], {
      env: {}, stdio: 'ignore', execArgv: ['--max-old-space-size=96'], serviceName: 'Do It For Me Word reader',
    });
    const timeout = setTimeout(() => {
      reject(new Error('Word extraction took too long. Try importing a shorter copy.'));
      child.kill();
    }, 12_000);
    child.once('spawn', () => child.postMessage(bytes));
    child.once('message', ({ text, error }: { text?: string; error?: string }) => {
      clearTimeout(timeout);
      if (text === undefined) reject(new Error(error ?? 'Could not read the Word document.'));
      else resolve(text);
      child.kill();
    });
    child.once('exit', () => {
      clearTimeout(timeout);
      reject(new Error('Could not read the Word document within the available resources.'));
    });
  });
}
