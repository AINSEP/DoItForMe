import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { loadNodePdf, pdfAssetPath, pdfAssetFolders } from './node-document.js';
import { createPdf, type PdfApi } from '../index.js';
import { createPdfLibEdits } from './pdf-lib.js';
import { createPdfJsText } from './pdfjs-text.js';
import type { PdfSignatureFont } from '../signing.js';
import type { PdfAssetRequest } from './browser.js';

const resolve = createRequire(import.meta.url).resolve;
export { openPdfRaster } from './raster.js';

export async function readPdfViewerAsset({ kind, filename }: PdfAssetRequest): Promise<Uint8Array> {
  if (!Object.hasOwn(pdfAssetFolders, kind) || !/^[\w-]+(?:\.[\w-]+)+$/u.test(filename)) {
    throw new Error('Unknown PDF viewer asset.');
  }
  return new Uint8Array(await readFile(path.join(pdfAssetPath({ folder: pdfAssetFolders[kind] }), filename)));
}

async function defaultFont() {
  return readFile(resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf'));
}

async function nodeText() {
  const { load, OPS } = await loadNodePdf();
  return createPdfJsText({
    load,
    imageOperators: new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat,
      OPS.paintInlineImageXObjectGroup, OPS.paintImageMaskXObject, OPS.paintImageMaskXObjectGroup, OPS.paintImageMaskXObjectRepeat]),
    pathOperators: { save: OPS.save, restore: OPS.restore, transform: OPS.transform, constructPath: OPS.constructPath, endPath: OPS.endPath,
      outlinePaints: new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]) },
  });
}

const signatureFontFiles: Record<PdfSignatureFont, string> = {
  'Great Vibes': 'GreatVibes-Regular.ttf', Allura: 'Allura-Regular.ttf', Sacramento: 'Sacramento-Regular.ttf',
};

async function signatureFont(font: PdfSignatureFont) {
  return readFile(new URL('../../assets/signature-fonts/' + signatureFontFiles[font], import.meta.url));
}

export function createNodePdf({ loadFont = defaultFont }: { loadFont?: () => Promise<Uint8Array> } = {}): PdfApi {
  let text: Promise<Awaited<ReturnType<typeof nodeText>> | undefined> | undefined;
  const getText = () => text ??= nodeText().catch(() => undefined);
  const unavailable = { kind: 'error', message: 'The PDF text engine could not be initialized.' } as const;
  return createPdf({
    edits: createPdfLibEdits({ loadFont, loadSignatureFont: signatureFont }),
    text: {
      signatureLines: async (input) => (await getText())?.signatureLines?.(input) ?? unavailable,
      profile: async (input) => (await getText())?.profile(input) ?? unavailable,
      extractText: async (input) => (await getText())?.extractText(input) ?? unavailable,
      layout: async (input) => (await getText())?.layout?.(input) ?? unavailable,
    },
  });
}

export { createTextPdf } from './text-pdf.js';
