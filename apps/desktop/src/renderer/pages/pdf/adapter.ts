/// <reference types="vite/client" />
import { createBrowserPdf } from '@difm/pdf/browser';
import PdfWorker from '@difm/pdf/worker?worker&inline';
import type { PdfBridge } from '@difm/contracts';

export function bindPdfViewer({ bridge }: { bridge: PdfBridge }) {
  return createBrowserPdf({ createWorker: () => new PdfWorker(), loadAsset: bridge.loadAsset });
}
