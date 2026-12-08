import { optionalMediaFailure } from '../optional-media.js';
import type { ImageProcessor } from '../../core/image-processor.js';
import type { LibraryItem } from '../../core/index.js';
import { maxScanPages, type OcrPage, type ScanEngine, type ScanRange } from '@difm/contracts';
import type { LibraryFileStore } from '../../core/index.js';
import type { OcrStore } from './store.js';
import { startLocalOcr } from '../ocr.js';
import { makePage } from '../../core/scan/recognize.js';
import { openScan, type OpenPdfRaster } from './raster.js';
import type { ScanVision } from '../../core/index.js';

type ScanPorts = { files: LibraryFileStore; store: OcrStore; vision: ScanVision; shutdown: AbortSignal };
type RunInput = { item: LibraryItem; range?: ScanRange; engine: ScanEngine; signal?: AbortSignal; validate: () => void };

function pageWindow({ range, pageCount }: { range?: ScanRange; pageCount: number }) {
  const selection = range ?? { first: 1, last: pageCount };
  if (selection.last > pageCount) throw new Error(`This file has ${pageCount} page(s).`);
  if (selection.last - selection.first >= maxScanPages) throw new Error(`Choose a range of up to ${maxScanPages} pages.`);
  return selection;
}

export async function runScan({ files, store, openPdfRaster, images, vision, shutdown, input }: ScanPorts & { input: RunInput; openPdfRaster: OpenPdfRaster; images: ImageProcessor }) {
  const { item, range, engine, validate } = input;
  const signal = AbortSignal.any([shutdown, AbortSignal.timeout(15 * 60_000), ...(input.signal ? [input.signal] : [])]);
  const source = await openScan({ item, files, openPdfRaster, images });
  try {
    const { pageCount } = source;
    const { first, last } = pageWindow({ range, pageCount });
    const reader = await (engine === 'local' ? startLocalOcr({ signal }) : vision.start({ signal }));
    const pages: OcrPage[] = [];
    try {
      for (let page = first; page <= last; page++) {
        signal.throwIfAborted();
        validate();
        const raster = await source.raster({ page });
        const lines = await reader.recognize(raster);
        pages.push(makePage({ page, engine, lines }));
      }
    } finally { await reader.close().catch(optionalMediaFailure); }
    signal.throwIfAborted();
    validate();
    store.savePages({ id: item.id, pageCount, pages });
    return { pageCount, pages: pages.map(({ page, text }) => ({ page, hasText: Boolean(text) })) };
  } finally { await source.close().catch(optionalMediaFailure); }
}

export function selectedPages({ store, id, range }: { store: OcrStore; id: string; range?: ScanRange }) {
  const stored = store.list({ id });
  const picked = stored.filter(({ page }) => !range || (page >= range.first && page <= range.last));
  if (!picked.length || (range && picked.length !== range.last - range.first + 1)) {
    throw new Error('Run OCR on every page in the requested range first.');
  }
  if (picked.length > maxScanPages) throw new Error(`Choose a range of up to ${maxScanPages} pages.`);
  const pages = picked.map(({ page }) => store.page({ id, page })!);
  if (!pages.some(({ lines }) => lines.some(({ words }) => words.length))) throw new Error('OCR found no usable text in these pages.');
  return pages;
}
