import type { BrowserWindow as Window } from 'electron';
import { slideSize, type DeckExportFormat, type SlideDeck } from '../../contracts/slides.ts';
import { maxDeckExportBytes } from '../../contracts/live-document.ts';
import type { SlideDocuments } from './html.ts';

type Cdp = (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>;
type RenderPage = { send: Cdp; close: () => Promise<void> };

function protectWindow(window: Window) {
  const { webContents } = window;
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-frame-navigate', (event) => event.preventDefault());
  webContents.session.setPermissionRequestHandler((_sender, _permission, done) => done(false));
  webContents.session.setPermissionCheckHandler(() => false);
  webContents.session.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, ({ url }, done) => {
    done({ cancel: !url.startsWith('data:') && url !== 'about:blank' });
  });
}

async function electronPage(): Promise<RenderPage> {
  const { BrowserWindow } = await import('electron');
  const window = new BrowserWindow({ show: false, ...slideSize, useContentSize: true, webPreferences: {
    offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'difm-slide-render',
    spellcheck: false, backgroundThrottling: false,
  } });
  const close = async () => { if (!window.isDestroyed()) window.destroy(); };
  try {
    protectWindow(window);
    await window.loadURL('about:blank');
    const cdp = window.webContents.debugger;
    cdp.attach('1.3');
    return { send: (method, params) => cdp.sendCommand(method, params) as Promise<Record<string, unknown>>, close };
  } catch (error) { await close(); throw error; }
}

function rethrowChromiumFailure(cause: unknown): never {
  throw new Error('HTML slide capture in browser mode needs an installed Playwright Chromium or DIFM_CHROMIUM_PATH. Use the Electron app to capture without it.', { cause });
}

async function browserPage(): Promise<RenderPage> {
  // Web dev uses an installed bundled Chromium or an explicit path without downloading anything.
  const { launchChromium } = await import('../composition/bridges/extensions-browser.ts');
  const browser = await launchChromium({ executablePath: process.env['DIFM_CHROMIUM_PATH'], timeout: 15_000 }).catch(rethrowChromiumFailure);
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/*', (route) => route.abort());
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    return { send: (method, params) => session.send(method as never, params as never), close: () => browser.close() };
  } catch (error) { await browser.close(); throw error; }
}

async function withPage<T>(scale: number, signal: AbortSignal | undefined, work: (load: (html: string) => Promise<Cdp>) => Promise<T>) {
  signal?.throwIfAborted();
  const page = await (process.versions['electron'] ? electronPage() : browserPage());
  const abort = () => { void page.close().catch(() => {}); };
  signal?.addEventListener('abort', abort, { once: true });
  const send: Cdp = async (method, params) => {
    signal?.throwIfAborted();
    return page.send(method, params);
  };
  try {
    await send('Emulation.setDeviceMetricsOverride', { ...slideSize, deviceScaleFactor: scale, mobile: false });
    const tree = await send('Page.getFrameTree') as { frameTree: { frame: { id: string } } };
    return await work(async (html) => {
      await send('Page.setDocumentContent', { frameId: tree.frameTree.frame.id, html });
      await send('Runtime.evaluate', { timeout: 15_000, awaitPromise: true,
        expression: 'Promise.race([Promise.all([document.fonts.ready,...Array.from(document.images, i => i.decode().catch(() => {}))]),new Promise(r => setTimeout(r,5000))]).then(() => true)' });
      return send;
    });
  } finally {
    signal?.removeEventListener('abort', abort);
    await page.close().catch(() => {});
  }
}

async function screenshot(send: Cdp) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, ...slideSize, scale: 1 }, captureBeyondViewport: true });
  if (typeof data !== 'string' || !data) throw new Error('Slide capture returned no image.');
  return data;
}

export function captureSlide(html: string, signal?: AbortSignal) {
  return withPage(1, signal, async (load) => screenshot(await load(html)));
}

async function printPdf(deck: SlideDeck, documents: SlideDocuments, load: (html: string) => Promise<Cdp>) {
  const { PDFDocument } = await import('pdf-lib');
  const result = await PDFDocument.create();
  result.setTitle(deck.title);
  for (const index of deck.slides.keys()) {
    const send = await load(await documents(deck, index));
    const { data } = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: false,
      paperWidth: slideSize.width / 96, paperHeight: slideSize.height / 96,
      marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0, pageRanges: '1' });
    const slide = await PDFDocument.load(Buffer.from(String(data), 'base64'));
    const [page] = await result.copyPages(slide, [0]);
    // Match the native Slides export's page size without rasterizing Chromium's PDF.
    page!.scale(slideSize.width / page!.getWidth(), slideSize.height / page!.getHeight());
    result.addPage(page!);
  }
  return result.save();
}

async function makePptx(deck: SlideDeck, documents: SlideDocuments, load: (html: string) => Promise<Cdp>) {
  const PowerPoint = (await import('pptxgenjs')).default as unknown as new () => import('pptxgenjs').default;
  const result = new PowerPoint();
  result.layout = 'LAYOUT_16x9';
  result.title = deck.title;
  for (const [index, { content }] of deck.slides.entries()) {
    const page = result.addSlide();
    const png = await screenshot(await load(await documents(deck, index)));
    page.addImage({ data: `data:image/png;base64,${png}`, x: 0, y: 0, w: 10, h: 5.625, altText: content.title });
    if (content.notes) page.addNotes(content.notes);
  }
  return new Uint8Array(await result.write({ outputType: 'nodebuffer', compression: true }) as Buffer);
}

export async function renderHtmlDeck(deck: SlideDeck, documents: SlideDocuments, format: DeckExportFormat, index: number, signal?: AbortSignal) {
  const bytes = await withPage(format === 'pdf' ? 1 : 2, signal, async (load) => {
    if (format === 'pdf') return printPdf(deck, documents, load);
    if (format === 'pptx') return makePptx(deck, documents, load);
    return new Uint8Array(Buffer.from(await screenshot(await load(await documents(deck, index))), 'base64'));
  });
  if (bytes.byteLength > maxDeckExportBytes) throw new Error('The slide export exceeds 64 MB.');
  return bytes;
}
