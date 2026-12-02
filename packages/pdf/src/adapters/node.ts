import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createPdf, type PdfApi } from '../index.js';
import { createPdfLibEdits } from './pdf-lib.js';
import { createPdfJsText } from './pdfjs-text.js';
import type { PdfSignatureFont } from '../signing.js';
import type { PdfAssetRequest } from './browser.js';

const resolve = createRequire(import.meta.url).resolve;
const pdfjsRoot = path.dirname(resolve('pdfjs-dist/package.json'));

const folders = { cMapUrl: 'cmaps', standardFontDataUrl: 'standard_fonts', wasmUrl: 'wasm' } as const;

function pathToAssets({ folder }: { folder: string }) {
  return path.join(pdfjsRoot, folder) + path.sep;
}

export async function readPdfViewerAsset({ kind, filename }: PdfAssetRequest): Promise<Uint8Array> {
  if (!Object.hasOwn(folders, kind) || !/^[\w-]+(?:\.[\w-]+)+$/u.test(filename)) {
    throw new Error('Unknown PDF viewer asset.');
  }
  return new Uint8Array(await readFile(path.join(pdfjsRoot, folders[kind], filename)));
}

async function defaultFont() {
  return readFile(resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf'));
}

async function nodeText() {
  const { getDocument, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  return createPdfJsText({
    load: ({ bytes }) => getDocument({
      data: new Uint8Array(bytes), useWorkerFetch: false, stopAtErrors: true,
      cMapUrl: pathToAssets({ folder: folders.cMapUrl }),
      standardFontDataUrl: pathToAssets({ folder: folders.standardFontDataUrl }),
      wasmUrl: pathToAssets({ folder: folders.wasmUrl }),
      iccUrl: pathToAssets({ folder: 'iccs' }),
    }),
    imageOperators: new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat,
      OPS.paintInlineImageXObjectGroup, OPS.paintImageMaskXObject, OPS.paintImageMaskXObjectGroup, OPS.paintImageMaskXObjectRepeat]),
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
    },
  });
}
