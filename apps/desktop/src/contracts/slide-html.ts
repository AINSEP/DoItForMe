import { slideSize, type DeckStyle, type SlideContent } from './slides.ts';

/** HTML slides are offline, script-free pages: the policy blocks scripts and every network request. */
export const slidePolicy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; ' +
  'img-src data: blob:; font-src data:; form-action \'none\'">';
const transparentPixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const libraryToken = /LIB:([0-9a-f-]{36})/giu;

export type SlideVars = { page: number; total: number; deck: string; title: string; section: string; source: string };

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/gu, (char) => `&#${char.charCodeAt(0)};`);
}

/** Library image references used by HTML slides, in `LIB:<uuid>` form. */
export function libraryRefs(html: string) {
  return new Set([...html.matchAll(libraryToken)].map(([, id]) => `LIB:${id!.toLowerCase()}`));
}

export function withImages(html: string, images: Readonly<Record<string, string>>) {
  return html.replace(libraryToken, (_token, id: string) => images[`LIB:${id.toLowerCase()}`] ?? transparentPixel);
}

/** Fills {{page}}-style placeholders and marks the nav item whose data-section matches the slide section. */
export function fillChrome(html: string, vars: SlideVars) {
  return html
    .replace(/\{\{\s*(page|total|deck|title|section|source)\s*\}\}/gu, (_match, key: keyof SlideVars) => escapeHtml(String(vars[key])))
    .replace(/data-section=(["'])(.*?)\1/gu, (match, _quote, name: string) =>
      name.trim().toLowerCase() === vars.section.trim().toLowerCase() && name.trim() ? `${match} data-current="true"` : match);
}

function fallbackText(slide: SlideContent): string[] {
  switch (slide.layout) {
    case 'title': return [slide.subtitle];
    case 'bullets': return slide.bullets;
    case 'two-column': return [`${slide.left.heading}: ${slide.left.text}`, `${slide.right.heading}: ${slide.right.text}`];
    default: return [];
  }
}

/** Older layouts inside an HTML deck render as a plain title and text page in the deck style. */
function fallbackHtml(slide: SlideContent) {
  const lines = fallbackText(slide).filter(Boolean).map((line) => `<p class="mt-3 text-xl text-muted">${escapeHtml(line)}</p>`).join('');
  return `<div class="flex h-full flex-col justify-center px-20"><h1 class="font-display text-5xl font-semibold tracking-tight">${escapeHtml(slide.title)}</h1>${lines}</div>`;
}

export function slideVars(slide: SlideContent, index: number, total: number, deck: string): SlideVars {
  const html = slide.layout === 'html' ? slide : undefined;
  return { page: index + 1, total, deck, title: slide.title, section: html?.section ?? '', source: html?.footnote ?? '' };
}

/** One 960×540 page: header, the slide body and footer, with Library images inlined. */
export function slideFrame({ slide, style, vars, images }: {
  slide: SlideContent; style: DeckStyle; vars: SlideVars; images: Readonly<Record<string, string>>;
}) {
  const showChrome = slide.layout !== 'html' || slide.chrome;
  const body = slide.layout === 'html' ? slide.html : fallbackHtml(slide);
  const chrome = (html: string) => showChrome ? fillChrome(html, vars) : '';
  const { width, height } = slideSize;
  const box = `position:relative;width:${width}px;height:${height}px;overflow:hidden;background:${style.colors.background};color:${style.colors.ink}`;
  return `<div class="difm-slide font-body" style="${box}">${withImages(chrome(style.header) + body + chrome(style.footer), images)}</div>`;
}

const reset = '<style>html,body{margin:0;padding:0;-webkit-font-smoothing:antialiased;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '::-webkit-scrollbar{display:none}.difm-slide{break-after:page;page-break-after:always}@page{size:13.3333in 7.5in;margin:0}</style>';

/** A complete offline document; several frames make a print document with one page per slide. */
export function slidesDocument({ css, frames }: { css: string; frames: readonly string[] }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${slidePolicy}<meta name="viewport" content="width=${slideSize.width}">` +
    `<style>${css}</style>${reset}</head><body>${frames.join('')}</body></html>`;
}

export function slideSources(slides: readonly SlideContent[], style: DeckStyle) {
  return [style.header, style.footer, ...slides.map((slide) => slide.layout === 'html' ? slide.html : fallbackHtml(slide))];
}
