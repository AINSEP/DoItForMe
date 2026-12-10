import { parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import tesseract from 'tesseract.js';
import { boundedWord } from '../core/scan/words.js';
import type { OcrLine } from '@difm/contracts';

type ScanRaster = { bytes: Uint8Array; width: number; height: number };

export type OcrWorkerReply = { lines: OcrLine[] } | { error: string };

function initialize() {
  const { createWorker, OEM, PSM } = tesseract;
  const langPath = path.join(path.dirname(fileURLToPath(import.meta.resolve('@tesseract.js-data/eng'))), '4.0.0_best_int');
  return new Promise<tesseract.Worker>((resolve, reject) => {
    const errorHandler = () => reject(new Error('Could not initialize the installed OCR engine.'));
    void createWorker('eng', OEM.LSTM_ONLY, { langPath, cacheMethod: 'none', errorHandler }).then(async (worker) => {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
      resolve(worker);
    }).catch(reject);
  });
}

async function recognize({ worker, raster }: { worker: tesseract.Worker; raster: ScanRaster }): Promise<OcrLine[]> {
  const { bytes, width, height } = raster;
  const { data } = await worker.recognize(Buffer.from(bytes), {}, { blocks: true });
  return (data.blocks ?? []).flatMap(({ paragraphs }) => paragraphs.flatMap(({ lines }) => lines.flatMap(({ text, words }) => {
    const positioned = words.flatMap(({ text, confidence, bbox: { x0, y0, x1, y1 } }) => boundedWord({
      text, confidence: confidence / 100, left: x0 / width, right: x1 / width, top: y0 / height, bottom: y1 / height,
    }));
    return text.trim() ? [{ text: text.trim(), words: positioned }] : [];
  })));
}

if (parentPort) {
  const port = parentPort;
  let started: ReturnType<typeof initialize> | undefined;
  port.on('message', (raster: ScanRaster) => {
    started ??= initialize();
    void started.then((worker) => recognize({ worker, raster })).then(
      (lines) => port.postMessage({ lines } satisfies OcrWorkerReply),
      () => port.postMessage({ error: 'Local OCR could not read this page. Try a clearer scan or retry OCR.' } satisfies OcrWorkerReply),
    );
  });
}
