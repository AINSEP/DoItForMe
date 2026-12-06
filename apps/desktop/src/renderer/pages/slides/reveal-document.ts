import revealCss from 'reveal.js/reveal.css?inline';
import revealScript from 'difm-reveal-umd?raw';
import { escapeHtml } from '../../../contracts/slide-html.ts';
import type { SlideDeck } from '../../../contracts/slides.ts';
import frameScript from './reveal-frame.js?raw';
import { slideDocument } from './HtmlSlide.tsx';

const frameCss = 'html,body{margin:0;height:100%;background:#0b0b0c;overflow:hidden}.reveal .slides section{padding:0}' +
  '.reveal .slides>section{width:960px;height:540px}.reveal iframe.difm-page{display:block;width:960px;height:540px;border:0;pointer-events:none;background:#fff}' +
  '.reveal .controls,.reveal .progress{color:#f5f5f5}.reveal .slide-number{font:12px ui-monospace,monospace;background:rgba(0,0,0,.4)}';

/**
 * The presentation document for a sandboxed frame (scripts allowed, no same-origin access). reveal.js handles
 * navigation, overview and transitions; each slide is its own script-free nested frame, so slide markup never runs code.
 * The two scripts are inlined verbatim: the inherited app policy allows exactly these by hash (vite.config.mts).
 */
export function revealDocument(deck: SlideDeck, start: number) {
  const sections = deck.slides.map(({ content }, index) => `<section data-title="${escapeHtml(content.title)}">` +
    `<iframe class="difm-page" sandbox="" tabindex="-1" title="${escapeHtml(content.title)}" srcdoc="${escapeHtml(slideDocument(deck, content, index))}"></iframe>` +
    `<aside class="notes">${escapeHtml(content.notes)}</aside></section>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${revealCss}</style><style>${frameCss}</style></head>` +
    `<body><div class="reveal" data-start="${start}"><div class="slides">${sections}</div></div>` +
    `<script>${revealScript}</script><script>${frameScript}</script></body></html>`;
}

export type RevealEvent = { eventName: string; index: number };

export function readRevealEvent(data: unknown): RevealEvent | undefined {
  if (typeof data !== 'string' || !data.startsWith('{')) return;
  try {
    const message = JSON.parse(data) as { namespace?: string; eventName?: string; state?: { indexh?: number } };
    if (message.namespace !== 'reveal' || typeof message.eventName !== 'string') return;
    return { eventName: message.eventName, index: message.state?.indexh ?? 0 };
  } catch { return undefined; }
}
