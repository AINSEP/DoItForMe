import { fileURLToPath } from 'node:url';
import type { utilityProcess } from 'electron';
import yauzl from 'yauzl';

export type WordProcess = Pick<typeof utilityProcess, 'fork'>;

function validateOle({ bytes }: { bytes: Buffer }) {
  const invalid = 'The .doc file does not contain a supported Word document.';
  if (bytes.length < 512 || bytes.subarray(0, 8).toString('hex') !== 'd0cf11e0a1b11ae1') throw new Error(invalid);
  const shift = bytes.readUInt16LE(30);
  if (![9, 12].includes(shift) || bytes.readUInt16LE(32) !== 6) throw new Error(invalid);
  const sectors = Math.floor(bytes.length / (1 << shift));
  for (const offset of [44, 64, 72]) {
    if (bytes.readUInt32LE(offset) > sectors) throw new Error(invalid);
  }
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

export function bindWordReader({ process }: { process: WordProcess }) {
  return async ({ bytes, format }: { bytes: Buffer; format: string }) => {
    if (format === 'doc') validateOle({ bytes });
    else await validateDocx({ bytes });
    return runWordProcess({ process, bytes });
  };
}

function runWordProcess({ bytes, process }: { bytes: Buffer; process: WordProcess }) {
  return new Promise<string>((resolve, reject) => {
    const child = process.fork(fileURLToPath(new URL('./word-worker.cjs', import.meta.url)), [], {
      env: {}, stdio: 'ignore', execArgv: ['--max-old-space-size=96'], serviceName: 'DIFM Word reader',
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
