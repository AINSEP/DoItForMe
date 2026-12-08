import { optionalMediaFailure } from '../optional-media.js';
import type { ImageProcessor } from '../../core/image-processor.js';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Library, LibraryItem } from '../../core/index.js';
import type { ExtractReview, ExtractState, FieldsSchema, ReviewSubmission, ScanEngine, ScanRange, TableSchema } from '@difm/contracts';
import { libraryItem, type LibraryFileStore } from '../../core/index.js';
import type { SaveReviewSheet } from '../../core/scan/ports.js';
import { openScan, type OpenPdfRaster } from './raster.js';
import { runScan, selectedPages } from './operations.js';
import { saveReviewSheet } from './reviews.js';
import { extractFields } from '../../core/scan/fields.js';
import { extractTable } from '../../core/scan/table.js';
import { createOcrStore } from './store.js';
import type { ScanVision } from '../../core/index.js';

type ExtractInput = { id: string; range?: ScanRange } & (
  { mode: 'fields'; schema: FieldsSchema } | { mode: 'table'; schema: TableSchema }
);

function bindPreview({ library, files, store, openPdfRaster, images }: { library: Library; files: LibraryFileStore; store: ReturnType<typeof createOcrStore>; openPdfRaster: OpenPdfRaster; images: ImageProcessor }) {
  return async ({ id, page }: { id: string; page: number }) => {
    const item = libraryItem({ library, id });
    const data = store.page({ id, page });
    if (!data) throw new Error('Run OCR on this page to open its preview.');
    const scan = await openScan({ item, files, openPdfRaster, images });
    try {
      const { bytes, width, height } = await scan.raster({ page });
      return { bytes: new Uint8Array(bytes), width, height, text: data.text };
    } finally { await scan.close().catch(optionalMediaFailure); }
  };
}

function bindExtraction({ store, changed }: { store: ReturnType<typeof createOcrStore>; changed: () => void }) {
  return (input: ExtractInput) => {
    const { id, range } = input;
    const pages = selectedPages({ store, id, range });
    const data = input.mode === 'fields' ? extractFields({ pages, schema: input.schema }) : extractTable({ pages, schema: input.schema });
    const review: ExtractReview = { id: randomUUID(), ...data, pages: pages.map(({ page }) => page) };
    store.saveReview({ id, review });
    changed();
    return review;
  };
}

function readState({ id, library, store, vision }: {
  id: string; library: Library; store: ReturnType<typeof createOcrStore>; vision: ScanVision;
}): ExtractState {
  libraryItem({ library, id });
  const review = store.review({ id });
  const sheetId = review && library.get({ id: review.id }) ? review.id : null;
  return { pageCount: store.count({ id }), pages: store.list({ id }), review, sheetId, visionEngine: vision.engine() };
}

export function createScanService({ db, library, files, saveSheet, changed, vision, openPdfRaster, images, transaction }: {
  db: DatabaseSync; library: Library; files: LibraryFileStore; saveSheet: SaveReviewSheet; changed: () => void; vision: ScanVision; openPdfRaster: OpenPdfRaster; images: ImageProcessor; transaction: (work: () => void) => void;
}) {
  const store = createOcrStore({ db, transaction });
  const extract = bindExtraction({ store, changed });
  const shutdown = new AbortController();
  let scanning: Promise<unknown> | undefined;
  const saving = new Map<string, Promise<LibraryItem>>();
  return {
    state: ({ id }: { id: string }) => readState({ id, library, store, vision }),
    page: store.page,
    pages: store.list,
    preview: bindPreview({ library, files, store, openPdfRaster, images }),
    scan: async ({ validate, ...input }: { id: string; range?: ScanRange; engine: ScanEngine; signal?: AbortSignal; validate?: () => void }) => {
      shutdown.signal.throwIfAborted();
      if (scanning) throw new Error('OCR is already running. Wait for it to finish and try again.');
      const item = libraryItem({ library, id: input.id });
      const work = runScan({ files, store, openPdfRaster, images, vision, shutdown: shutdown.signal, input: { ...input, item,
        validate: () => { libraryItem({ library, id: item.id }); validate?.(); },
      } });
      scanning = work;
      try { const summary = await work; changed(); return summary; }
      finally { scanning = undefined; }
    },
    extract: (input: ExtractInput) => {
      shutdown.signal.throwIfAborted();
      if (saving.has(input.id)) throw new Error('Wait for the review to finish saving.');
      libraryItem({ library, id: input.id });
      return extract(input);
    },
    save: async ({ id, submission }: { id: string; submission: ReviewSubmission }) => {
      shutdown.signal.throwIfAborted();
      if (saving.has(id)) throw new Error('This review is already saving.');
      const item = libraryItem({ library, id });
      const review = store.review({ id });
      if (!review) throw new Error('Prepare an extraction review first.');
      const work = saveReviewSheet({ review, submission, item, library, saveSheet, validate: () => { libraryItem({ library, id }); } });
      saving.set(id, work);
      try { return await work; }
      finally { saving.delete(id); }
    },
    close: async () => {
      shutdown.abort();
      await Promise.allSettled([scanning, ...saving.values()]);
    },
  };
}

export type ScanService = ReturnType<typeof createScanService>;
