import { frameSizes, type DesignScreen } from '../../../contracts/design.ts';
import { screenDocument } from './screen-document.ts';

function loaded(frame: HTMLIFrameElement) {
  return new Promise<Document>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The screen took too long to render.')), 15_000);
    frame.addEventListener('load', () => {
      clearTimeout(timer);
      const doc = frame.contentDocument;
      if (doc) resolve(doc); else reject(new Error('The screen could not be rendered.'));
    }, { once: true });
  });
}

/**
 * html2canvas clones the page into a child frame and adds a <base> to it, which the app's `base-uri 'none'` policy
 * reports as a violation. Screens have no relative URLs, so the capture frame skips inserting <base> elements.
 */
function skipBaseElements(view: Window | null) {
  const node = (view as (Window & { Node?: typeof Node }) | null)?.Node?.prototype;
  if (!node) return;
  const insertBefore = node.insertBefore;
  node.insertBefore = function insertWithoutBase<T extends Node>(this: Node, child: T, before: Node | null): T {
    return child.nodeName === 'BASE' ? child : insertBefore.call(this, child, before) as T;
  };
}

const nextFrame = () => new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()); });

/** The page height at the device viewport, kept between the viewport and the frame's maximum. */
function measure(doc: Document, frame: DesignScreen['frame']) {
  const { height, maxHeight } = frameSizes[frame];
  const content = Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0);
  return Math.min(maxHeight, Math.max(height, Math.ceil(content)));
}

/**
 * Renders the screen in a hidden same-origin, script-free frame and rasterizes it. The full page is captured (and its
 * height measured) unless `viewport` asks for the first device viewport only.
 */
export async function captureScreen(screen: Pick<DesignScreen, 'html' | 'css' | 'frame'>, assets: ReadonlyMap<string, string>,
  { type = 'image/jpeg', viewport = false }: { type?: string; viewport?: boolean } = {}) {
  const { default: html2canvas } = await import('html2canvas-pro');
  const { width, height: deviceHeight } = frameSizes[screen.frame];
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-30000px;top:0;width:${width}px;height:${deviceHeight}px;border:0;pointer-events:none`;
  frame.srcdoc = screenDocument(screen, assets);
  const ready = loaded(frame);
  document.body.append(frame);
  try {
    const doc = await ready;
    await doc.fonts.ready;
    skipBaseElements(frame.contentWindow);
    const height = viewport ? deviceHeight : measure(doc, screen.frame);
    if (height !== deviceHeight) { frame.style.height = `${height}px`; await nextFrame(); }
    const canvas = await html2canvas(doc.documentElement, { width, height, windowWidth: width, windowHeight: height, scale: 1, logging: false, useCORS: false });
    return { dataUrl: canvas.toDataURL(type, 0.86), width, height };
  } finally {
    frame.remove();
  }
}
