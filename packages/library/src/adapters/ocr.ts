import { Worker } from 'node:worker_threads';
import type { OcrWorkerReply } from './tesseract-worker.js';

type ScanRaster = { bytes: Uint8Array; width: number; height: number };
type OcrWord = { text: string; left: number; top: number; right: number; bottom: number };
export type OcrLine = { text: string; words: OcrWord[] };
const bound = (value: number) => Math.max(0, Math.min(1, value));

export function boundedWord(word: OcrWord): OcrWord[] {
  const { text, left, top, right, bottom } = word;
  const box = { left: bound(left), top: bound(top), right: bound(right), bottom: bound(bottom) };
  return text.trim() && box.right > box.left && box.bottom > box.top ? [{ text: text.trim(), ...box }] : [];
}

function recognizePage({ worker, raster, signal }: { worker: Worker; raster: ScanRaster; signal: AbortSignal }) {
  return new Promise<OcrLine[]>((resolve, reject) => {
    const finish = () => {
      worker.off('message', receive);
      worker.off('error', fail);
      worker.off('exit', exit);
      signal.removeEventListener('abort', abort);
    };
    const fail = (error: unknown) => { finish(); reject(error); };
    const abort = () => fail(signal.reason);
    const exit = () => fail(new Error('The local OCR worker stopped.'));
    const receive = (reply: OcrWorkerReply) => {
      finish();
      if ('error' in reply) reject(new Error(reply.error));
      else resolve(reply.lines);
    };
    signal.throwIfAborted();
    worker.once('message', receive);
    worker.once('error', fail);
    worker.once('exit', exit);
    signal.addEventListener('abort', abort, { once: true });
    try { worker.postMessage(raster); }
    catch (error) { fail(error); }
  });
}

export function startLocalOcr({ signal }: { signal: AbortSignal }) {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./tesseract-worker.js', import.meta.url));
  // Keep a worker failure between page requests from surfacing as an uncaught event.
  worker.on('error', () => {});
  return {
    close: () => worker.terminate(),
    recognize: (raster: ScanRaster) => recognizePage({ worker, raster, signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]) }),
  };
}
