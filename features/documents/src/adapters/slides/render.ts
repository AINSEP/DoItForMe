import { createSlideRenderer as createOfficeRenderer } from '@jini-ai/office/slides/pptx';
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
function makePptx({ deck, documents, page, signal, report }: {
  deck: SlideDeck; documents: SlideDocuments; page: SlideCapture; signal?: AbortSignal; report?: DocumentFailure;
}) {
  // The caller opened this page and closes it, so the writer must not.
  const writer = createOfficeRenderer({ open: async () => ({ ...page, close: async () => {} }), report });
  return writer.render(deck as unknown as OfficeDeck, (_deck, index) => documents(deck, index), 'pptx', 0, signal);
}

export function createSlideRenderer({ open, merge = pdfMerger, report }: {
  open: OpenSlideCapture; merge?: PdfMerger; report?: DocumentFailure;
}): SlideRenderer {
  const withPage = async <T>(scale: number, signal: AbortSignal | undefined, work: (page: SlideCapture) => Promise<T>) => {
    signal?.throwIfAborted();
    const page = await open({ scale, signal });
    const close = () => page.close().catch((error: unknown) => { report?.({ operation: 'deck.capture', error }); });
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
        load: (html) => check(() => page.load(html)),
        captureScreenshot: (...args) => check(() => page.captureScreenshot(...args)),
        print: () => check(page.print),
        ...(page.separateText && { separateText: () => check(() => page.separateText!()) }),
        close,
      }));
    } catch (error) {
      signal?.throwIfAborted();
      throw error;
    } finally {
      signal?.removeEventListener('abort', abort);
      await close();
    }
  };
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
