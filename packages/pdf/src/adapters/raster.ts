import type { PDFPageProxy } from 'pdfjs-dist';
import { pdfJsFailure } from './pdfjs-text.js';
import { loadNodePdf } from './node-document.js';

const longEdge = 2400;

async function rasterize({ page }: { page: PDFPageProxy }) {
  const { createCanvas } = await import('@napi-rs/canvas');
  const natural = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(4, longEdge / Math.max(natural.width, natural.height)) });
  const canvas = createCanvas(Math.max(1, Math.ceil(viewport.width)), Math.max(1, Math.ceil(viewport.height)));
  try {
    await page.render({
      canvas: canvas as unknown as HTMLCanvasElement,
      viewport, background: '#ffffff',
    }).promise;
    return { bytes: await canvas.encode('jpeg', 92), width: canvas.width, height: canvas.height };
  } finally {
    canvas.width = canvas.height = 1;
    page.cleanup();
  }
}

export async function openPdfRaster({ bytes }: { bytes: Uint8Array }) {
  const { load } = await loadNodePdf();
  const task = load({ bytes, maxImageSize: 40_000_000 });
  try {
    const doc = await task.promise;
    return {
      pageCount: doc.numPages,
      raster: async ({ page }: { page: number }) => rasterize({ page: await doc.getPage(page) }),
      close: () => task.destroy(),
    };
  } catch (error) {
    await task.destroy().catch(() => {});
    throw new Error(pdfJsFailure({ error }).message);
  }
}
