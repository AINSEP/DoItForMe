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

/** Renders the screen in a hidden same-origin, script-free frame and rasterizes its first viewport. */
export async function captureScreen(screen: Pick<DesignScreen, 'html' | 'css' | 'frame'>, assets: ReadonlyMap<string, string>, type = 'image/jpeg') {
  const { default: html2canvas } = await import('html2canvas-pro');
  const { width, height } = frameSizes[screen.frame];
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-30000px;top:0;width:${width}px;height:${height}px;border:0;pointer-events:none`;
  frame.srcdoc = screenDocument(screen, assets);
  const ready = loaded(frame);
  document.body.append(frame);
  try {
    const doc = await ready;
    await doc.fonts.ready;
    const canvas = await html2canvas(doc.documentElement, { width, height, windowWidth: width, windowHeight: height, scale: 1, logging: false, useCORS: false });
    return { dataUrl: canvas.toDataURL(type, 0.86), width, height };
  } finally {
    frame.remove();
  }
}
