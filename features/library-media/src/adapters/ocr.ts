import { Worker } from 'node:worker_threads';
import type { OcrWorkerReply } from './tesseract-worker.js';

import type { OcrLine } from '@difm/contracts';
import { workerEntry } from './worker-entry.js';
import type { ScanRaster } from '../core/index.js';

function recognizePage({ worker, raster, signal }: { worker: Worker; raster: ScanRaster; signal: AbortSignal }) {
  return new Promise<OcrLine[]>((resolve, reject) => {
    const finish = () => {
      worker.off('message', receive);
      worker.off('error', rejectPage);
      worker.off('exit', exit);
      signal.removeEventListener('abort', abort);
    };
    const rejectPage = (error: unknown) => { finish(); reject(error); };
    const abort = () => rejectPage(signal.reason);
    const exit = () => rejectPage(new Error('The local OCR worker stopped.'));
    const receive = (reply: OcrWorkerReply) => {
      finish();
      if ('error' in reply) reject(new Error(reply.error));
      else resolve(reply.lines);
    };
    signal.throwIfAborted();
    worker.once('message', receive);
    worker.once('error', rejectPage);
    worker.once('exit', exit);
    signal.addEventListener('abort', abort, { once: true });
    try { worker.postMessage(raster); }
    catch (error) { rejectPage(error); }
  });
}

export function startLocalOcr({ signal }: { signal: AbortSignal }) {
  signal.throwIfAborted();
  const worker = new Worker(workerEntry({ owner: import.meta.url, stem: 'tesseract-worker' }));
  // Keep a worker failure between page requests from surfacing as an uncaught event.
  worker.on('error', () => {});
  return {
    close: () => worker.terminate(),
    recognize: (raster: ScanRaster) => recognizePage({ worker, raster, signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]) }),
  };
}
