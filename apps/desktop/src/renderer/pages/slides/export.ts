import { deckExportMime, deckExportName, type DeckExportFormat, type DecksBridge, type SlideDeck } from '../../../contracts/slides.ts';
import type PptxGenJS from 'pptxgenjs';
import { assetKey, readAsset } from './slide-assets.ts';
import { drawScene, makeScene, slideFont, slideHeight, slideWidth } from './slide-design.ts';

export type ExportFormat = DeckExportFormat;
// NodeNext and the renderer's bundler resolution model the package default differently.
type PptxConstructor = typeof PptxGenJS extends { default: infer Constructor } ? Constructor : typeof PptxGenJS;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function prepareExport(bridge: DecksBridge, deck: SlideDeck) {
  const canvas = document.createElement('canvas');
  canvas.width = slideWidth;
  canvas.height = slideHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Slide rendering is unavailable.');
  const assets = new Map<string, ReturnType<typeof readAsset>>();
  const scene = async ({ content }: SlideDeck['slides'][number], index: number) => {
    const key = assetKey(content);
    let asset = assets.get(key);
    if (!asset) {
      asset = readAsset(bridge, key);
      assets.set(key, asset);
    }
    try { return makeScene(context, content, deck.theme, await asset); }
    catch (error) { throw new Error(`Slide ${index + 1} · ${error instanceof Error ? error.message : 'Could not load its Library asset.'}`); }
  };
  return { canvas, scene };
}

async function exportPdf(bridge: DecksBridge, deck: SlideDeck) {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(deck.title);
  const { canvas, scene } = prepareExport(bridge, deck);
  for (const [index, slide] of deck.slides.entries()) {
    drawScene(await scene(slide, index));
    const image = await pdf.embedPng(canvas.toDataURL('image/png'));
    const page = pdf.addPage([960, 540]);
    page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  }
  return new Blob([new Uint8Array(await pdf.save())], { type: deckExportMime.pdf });
}

function imageData(image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Slide image rendering is unavailable.');
  context.drawImage(image, 0, 0);
  return canvas.toDataURL('image/jpeg', .9);
}

async function exportPptx(bridge: DecksBridge, deck: SlideDeck) {
  const { default: PowerPoint } = await import('pptxgenjs') as unknown as { default: PptxConstructor };
  const pptx = new PowerPoint();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = deck.title;
  pptx.subject = deck.title;
  const { scene } = prepareExport(bridge, deck);
  const inches = (pixels: number) => pixels / 96;
  for (const [index, slide] of deck.slides.entries()) {
    const { background, graphics } = await scene(slide, index);
    const page = pptx.addSlide();
    page.background = { color: background.slice(1) };
    for (const graphic of graphics) {
      const { x, y, w, h } = graphic;
      const geometry = { x: inches(x), y: inches(y), w: inches(w), h: inches(h) };
      if (graphic.type === 'image') {
        page.addImage({ ...geometry, data: imageData(graphic.image), altText: slide.content.layout === 'image' ? slide.content.image?.alt : undefined });
      } else if (graphic.type === 'rect') {
        const color = graphic.color.slice(1);
        page.addShape(pptx.ShapeType.rect, { ...geometry, line: { transparency: 100 }, fill: { color } });
      } else {
        page.addText(graphic.line, { ...geometry, fontFace: slideFont, fontSize: graphic.size * .75, bold: graphic.bold,
          color: graphic.color.slice(1), align: graphic.align, margin: 0, valign: 'middle', wrap: false });
      }
    }
    if (slide.content.notes) page.addNotes(slide.content.notes);
  }
  const blob = await pptx.write({ outputType: 'blob', compression: true }) as Blob;
  return new Blob([blob], { type: deckExportMime.pptx });
}

async function exportPng(bridge: DecksBridge, deck: SlideDeck, slideId?: string) {
  const index = slideId ? deck.slides.findIndex(({ id }) => id === slideId) : 0;
  const slide = deck.slides[index];
  if (!slide) throw new Error('This slide is unavailable.');
  const { canvas, scene } = prepareExport(bridge, deck);
  drawScene(await scene(slide, index));
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error('Slide capture returned no image.'));
  }, deckExportMime.png));
}

export async function downloadDeck(bridge: DecksBridge, deck: SlideDeck, format: ExportFormat, slideId?: string) {
  const saved = await bridge.request({ type: 'export', id: deck.id, revision: deck.revision, format, slideId });
  if ('bytes' in saved) {
    download(new Blob([new Uint8Array(saved.bytes)], { type: deckExportMime[format] }), saved.name);
    return;
  }
  const blob = await renderDeck(bridge, saved, format, slideId);
  const position = slideId ? saved.slides.findIndex(({ id }) => id === slideId) + 1 : 1;
  download(blob, deckExportName(saved.title, format, position));
}

export function renderDeck(bridge: DecksBridge, deck: SlideDeck, format: ExportFormat, slideId?: string) {
  if (format === 'png') return exportPng(bridge, deck, slideId);
  return format === 'pdf' ? exportPdf(bridge, deck) : exportPptx(bridge, deck);
}
