import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { slideSize } from '../../contracts/slides.ts';

/** A Chrome DevTools Protocol page session: Electron's debugger in the app, headless Chromium in browser mode. */
export type CdpPage = { send: (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>; close: () => Promise<void> };
export type OpenPage = () => Promise<CdpPage>;

const points = (value: number) => value / 72;

async function evaluate(page: CdpPage, expression: string) {
  const reply = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  return (reply['result'] as { value?: unknown } | undefined)?.value;
}

async function settle(page: CdpPage) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await evaluate(page, 'document.readyState') === 'complete') break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await evaluate(page, 'document.fonts.ready.then(() => Promise.all([...document.images].map((image) => image.decode().catch(() => null)))).then(() => true)');
}

/** Loads a slide document from a private temporary file and hands the page to the work callback. */
async function withDocument<T>(openPage: OpenPage, html: string, scale: number, count: number, work: (page: CdpPage) => Promise<T>) {
  const directory = await mkdtemp(path.join(tmpdir(), 'difm-slides-'));
  const file = path.join(directory, 'deck.html');
  await writeFile(file, html, { mode: 0o600 });
  const page = await openPage();
  try {
    await page.send('Emulation.setDeviceMetricsOverride', { width: slideSize.width, height: slideSize.height * Math.max(1, count), deviceScaleFactor: scale, mobile: false });
    await page.send('Page.navigate', { url: pathToFileURL(file).href });
    await settle(page);
    return await work(page);
  } finally {
    await page.close().catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
}

/** One PNG per slide, captured from a document that stacks the slides at 960×540 each. */
export function captureSlides(openPage: OpenPage, html: string, count: number, scale = 1) {
  return withDocument(openPage, html, scale, count, async (page) => {
    const shots: Uint8Array[] = [];
    for (let index = 0; index < count; index += 1) {
      const clip = { x: 0, y: index * slideSize.height, width: slideSize.width, height: slideSize.height, scale: 1 };
      const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
      shots.push(new Uint8Array(Buffer.from(String(data), 'base64')));
    }
    return shots;
  });
}

/** Vector PDF with selectable text and one 960×540 page per slide. */
export function printSlides(openPage: OpenPage, html: string, count: number) {
  return withDocument(openPage, html, 1, count, async (page) => {
    // Pages are 960×540 PDF points (13.33×7.5 in, the PowerPoint widescreen size); the 960×540 CSS px slides scale up to fill them.
    const { data } = await page.send('Page.printToPDF', {
      printBackground: true, preferCSSPageSize: false, paperWidth: points(slideSize.width), paperHeight: points(slideSize.height), scale: 96 / 72,
      marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0, generateTaggedPDF: true,
    });
    return new Uint8Array(Buffer.from(String(data), 'base64'));
  });
}
