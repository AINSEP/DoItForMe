import { libraryRefs, slideFrame, slideSources, slidesDocument, slideVars } from '../../contracts/slide-html.ts';
import { defaultDeckStyle, type DeckDraft, type DeckRender, type SlideContent } from '../../contracts/slides.ts';
import { compileScreenCss } from '../design/tailwind.ts';
import type { DesktopLibrary } from '../library-wiring.ts';
import type { SlideAssets } from './assets.ts';
import { captureSlides, printSlides, type OpenPage } from './render.ts';

export const hasHtml = (deck: Pick<DeckDraft, 'slides' | 'style'>) => Boolean(deck.style) || deck.slides.some(({ content }) => content.layout === 'html');

function mimeOf(bytes: Uint8Array) {
  return bytes[0] === 0x89 && bytes[1] === 0x50 ? 'image/png' : 'image/jpeg';
}

/** Library images inlined as data URLs; a small cache keeps live refreshes cheap. */
export function createImageCache(assets: Pick<SlideAssets, 'image'>) {
  const cache = new Map<string, string>();
  return async (refs: Iterable<string>) => {
    const images: Record<string, string> = {};
    for (const ref of refs) {
      let url = cache.get(ref);
      if (!url) {
        const bytes = await assets.image(ref).catch(() => undefined);
        if (!bytes) continue;
        url = `data:${mimeOf(bytes)};base64,${Buffer.from(bytes).toString('base64')}`;
        if (cache.size > 60) cache.delete(cache.keys().next().value!);
        cache.set(ref, url);
      }
      images[ref] = url;
    }
    return images;
  };
}
export type ImageCache = ReturnType<typeof createImageCache>;

/** The compiled Tailwind CSS (deck style tokens and fonts) and inlined images every HTML slide needs. */
export async function deckRender(deck: Pick<DeckDraft, 'slides' | 'style'>, images: ImageCache): Promise<DeckRender> {
  const style = deck.style ?? defaultDeckStyle;
  const sources = slideSources(deck.slides.map(({ content }) => content), style);
  const css = await compileScreenCss(sources, style);
  return { css, images: await images(new Set(sources.flatMap((html) => [...libraryRefs(html)]))) };
}

export function deckDocument(deck: Pick<DeckDraft, 'slides' | 'style' | 'title'>, render: DeckRender, only?: readonly SlideContent[]) {
  const style = deck.style ?? defaultDeckStyle;
  const total = deck.slides.length;
  const frames = deck.slides.map(({ content }, index) => ({ content, index }))
    .filter(({ content }) => !only || only.includes(content))
    .map(({ content, index }) => slideFrame({ slide: content, style, images: render.images, vars: slideVars(content, index, total, deck.title) }));
  return { html: slidesDocument({ css: render.css, frames }), count: frames.length };
}

async function pptxBytes(deck: DeckDraft, shots: Uint8Array[]) {
  // The CommonJS build exports the class itself; its types describe an ES default export.
  const PowerPoint = (await import('pptxgenjs')).default as unknown as new () => import('pptxgenjs').default;
  const pptx = new PowerPoint();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = deck.title;
  deck.slides.forEach(({ content }, index) => {
    const page = pptx.addSlide();
    page.addImage({ data: `data:image/png;base64,${Buffer.from(shots[index]!).toString('base64')}`, x: 0, y: 0, w: 10, h: 5.625,
      altText: content.title });
    if (content.notes) page.addNotes(content.notes);
  });
  return new Uint8Array(await pptx.write({ outputType: 'nodebuffer', compression: true }) as Buffer);
}

export async function exportDeck({ deck, render, openPage, format, library }: {
  deck: DeckDraft; render: DeckRender; openPage: OpenPage; format: 'pdf' | 'pptx'; library: DesktopLibrary;
}) {
  const { html, count } = deckDocument(deck, render);
  const bytes = format === 'pdf' ? await printSlides(openPage, html, count) : await pptxBytes(deck, await captureSlides(openPage, html, count, 2));
  const name = `${deck.title.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '_').trim() || 'Slides'}.${format}`;
  const item = await library.library.save({ name, source: 'slides-export', stage: ({ name: file }) => library.files.stageBytes({ name: file, bytes }) });
  return { name, libraryId: item.id, bytes };
}
