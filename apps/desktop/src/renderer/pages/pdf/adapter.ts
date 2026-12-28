/// <reference types="vite/client" />
import { createBrowserPdf } from '@jini-ai/office/pdf/pdfjs-browser';
import PdfWorker from '@jini-ai/office/pdf/worker?worker&inline';
import type { PdfBridge } from '@difm/contracts';

export function bindPdfViewer({ bridge }: { bridge: PdfBridge }) {
  return createBrowserPdf({ createWorker: () => new PdfWorker(), loadAsset: bridge.loadAsset });
}
