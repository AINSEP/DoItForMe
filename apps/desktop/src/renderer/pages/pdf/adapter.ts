import { createBrowserPdf } from '@difm/pdf/browser';
import PdfWorker from '@difm/pdf/worker?worker&inline';
import type { PdfBridge } from '../../../contracts/pdf.ts';

export function bindPdfViewer({ bridge }: { bridge: PdfBridge }) {
  return createBrowserPdf({ createWorker: () => new PdfWorker(), loadAsset: bridge.loadAsset });
}
