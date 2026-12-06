import { useEffect, useRef, useState } from 'react';
import { slideFrame, slidesDocument, slideVars } from '../../../contracts/slide-html.ts';
import { defaultDeckStyle, slideSize, type SlideContent, type SlideDeck } from '../../../contracts/slides.ts';

export const isHtmlDeck = (deck: Pick<SlideDeck, 'slides' | 'style'>) => Boolean(deck.style) || deck.slides.some(({ content }) => content.layout === 'html');

/** The offline document for one slide, composed exactly as main composes it for capture and export. */
export function slideDocument(deck: SlideDeck, content: SlideContent, index: number) {
  const style = deck.style ?? defaultDeckStyle;
  const render = deck.render ?? { css: '', images: {} };
  const frame = slideFrame({ slide: content, style, images: render.images, vars: slideVars(content, index, deck.slides.length, deck.title) });
  return slidesDocument({ css: render.css, frames: [frame] });
}

function useWidth() {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { box, width };
}

/** A script-free, sandboxed frame scaled to fit its container at 16:9. */
export function HtmlSlideFrame({ deck, content, index, label }: { deck: SlideDeck; content: SlideContent; index: number; label: string }) {
  const { box, width } = useWidth();
  const scale = width / slideSize.width;
  return <div ref={box} className="difm-slide-html" role="img" aria-label={label}>
    {width > 0 && <iframe sandbox="" title={label} tabIndex={-1} srcDoc={slideDocument(deck, content, index)}
      style={{ width: slideSize.width, height: slideSize.height, transform: `scale(${scale})` }} />}
  </div>;
}
