// The shared PowerPoint writer absorbs the interop difference between Node ESM and the explicit TS loader.
import type { createSlideRenderer as createOfficeRenderer } from '@jini-ai/office/slides/pptx';
import { PDFDocument } from 'pdf-lib';
import { maxDeckExportBytes, slideSize, type SlideDeck } from '@difm/contracts';
import type { DocumentFailure } from '../../core/library-ports.js';
import type { OpenSlideCapture, PdfMerger, SlideCapture, SlideDocuments, SlideRenderer } from '../../core/slide-ports.js';

const pdfMerger: PdfMerger = async ({ title, pages }) => {
  const result = await PDFDocument.create();
  result.setTitle(title);
  for await (const bytes of pages) {
    const slide = await PDFDocument.load(bytes);
    const [page] = await result.copyPages(slide, [0]);
    // Match the native Slides export's page size without rasterizing Chromium's PDF.
    page!.scale(slideSize.width / page!.getWidth(), slideSize.height / page!.getHeight());
    result.addPage(page!);
  }
  return result.save();
};

function pngBase64(bytes: Uint8Array) {
  if (!bytes.length) throw new Error('Slide capture returned no image.');
  if (bytes.length > maxDeckExportBytes) throw new Error('The slide export exceeds 64 MB.');
  return Buffer.from(bytes).toString('base64');
}

async function* printPages(deck: SlideDeck, documents: SlideDocuments, page: SlideCapture) {
  for (const index of deck.slides.keys()) {
    await page.load(await documents(deck, index));
    yield await page.print();
  }
}

type OfficeDeck = Parameters<ReturnType<typeof createOfficeRenderer>['render']>[0];

/** The shared writer turns slide text into PowerPoint text boxes over a picture of everything else. */
async function makePptx({ deck, documents, page, signal, report }: {
  deck: SlideDeck; documents: SlideDocuments; page: SlideCapture; signal?: AbortSignal; report?: DocumentFailure;
}) {
  const { createSlideRenderer } = await import('@jini-ai/office/slides/pptx');
  // The caller opened this page and closes it, so the writer must not.
  const writer = createSlideRenderer({ open: async () => ({ ...page, close: async () => {} }), report });
  return writer.render(deck as unknown as OfficeDeck, (_deck, index) => documents(deck, index), 'pptx', 0, signal);
}

/** Limits each page operation, not the whole export: a long deck can fairly take longer. */
function operationLimit(timeoutMs: number, close: () => Promise<void>) {
  let expired: Error | undefined;
  const run = async <R>(operation: () => Promise<R>) => {
    // The shared writer retries a failed text step, so nothing may run after the limit.
    if (expired) throw expired;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        expired = new Error(`A slide took longer than ${timeoutMs / 1000} seconds to render, so the export was stopped.`);
        void close();
        reject(expired);
      }, timeoutMs);
    });
    try {
      return await Promise.race([operation(), deadline]);
    } finally {
      clearTimeout(timer);
    }
  };
  return { run, expired: () => expired };
}

type PageOptions = { open: OpenSlideCapture; report?: DocumentFailure; timeoutMs: number };

/** Opens one capture page for a job, limits and checks what it does, and always closes it. */
function pageRunner({ open, report, timeoutMs }: PageOptions) {
  return async <T>(scale: number, signal: AbortSignal | undefined, work: (page: SlideCapture) => Promise<T>) => {
    signal?.throwIfAborted();
    const page = await open({ scale, signal });
    let closing: Promise<void> | undefined;
    // Cancellation, the limit and normal completion can each close the page.
    const close = () => closing ??= page.close().catch((error: unknown) => { report?.({ operation: 'deck.capture', error }); });
    const limit = operationLimit(timeoutMs, close);
    const abort = () => { void close(); };
    signal?.addEventListener('abort', abort, { once: true });
    const check = async <R>(operation: () => Promise<R>) => {
      signal?.throwIfAborted();
      const value = await operation();
      signal?.throwIfAborted();
      return value;
    };
    try {
      return await check(() => work({
        load: (html) => check(() => limit.run(() => page.load(html))),
        captureScreenshot: (...args) => check(() => limit.run(() => page.captureScreenshot(...args))),
        print: () => check(() => limit.run(page.print)),
        ...(page.separateText && { separateText: () => check(() => limit.run(() => page.separateText!())) }),
        close,
      }));
    } catch (error) {
      signal?.throwIfAborted();
      // The shared writer replaces the message of whatever fails inside it.
      throw limit.expired() ?? error;
    } finally {
      signal?.removeEventListener('abort', abort);
      await close();
    }
  };
}

export function createSlideRenderer({ open, merge = pdfMerger, report, timeoutMs = 15_000 }: {
  open: OpenSlideCapture; merge?: PdfMerger; report?: DocumentFailure; timeoutMs?: number;
}): SlideRenderer {
  const withPage = pageRunner({ open, report, timeoutMs });
  return {
    capture: (html, signal) => withPage(1, signal, async (page) => {
      await page.load(html);
      return pngBase64((await page.captureScreenshot({})).bytes);
    }),
    render: async (deck, documents, format, index, signal) => {
      const bytes = await withPage(format === 'pdf' ? 1 : 2, signal, async (page) => {
        if (format === 'pdf') return merge({ title: deck.title, pages: printPages(deck, documents, page) });
        if (format === 'pptx') return makePptx({ deck, documents, page, signal, report });
        await page.load(await documents(deck, index));
        const { bytes: png } = await page.captureScreenshot({});
        if (!png.length) throw new Error('Slide capture returned no image.');
        return png;
      });
      if (bytes.byteLength > maxDeckExportBytes) throw new Error('The slide export exceeds 64 MB.');
      return bytes;
    },
  };
}
