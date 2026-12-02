import { Worker } from 'node:worker_threads';
import type { OcrLine, OcrPage, OcrWord } from '../../contracts/ocr.ts';
import type { ScanRaster } from './raster.ts';
import type { OcrWorkerReply } from './tesseract-worker.ts';

const wordLimit = 2400;
const textLimit = 24_000;
const bound = (value: number) => Math.max(0, Math.min(1, value));

export function makePage({ page, engine, lines }: Pick<OcrPage, 'page' | 'engine' | 'lines'>): OcrPage {
  const text = lines.map((line) => line.text).join('\n');
  if (text.length > textLimit || lines.reduce((sum, line) => sum + line.words.length, 0) > wordLimit) {
    throw new Error(`Page ${page} exceeds the OCR text limit. Choose a less dense scan.`);
  }
  return { page, engine, text, lines };
}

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
