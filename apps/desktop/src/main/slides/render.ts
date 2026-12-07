import type { BrowserWindow as Window } from 'electron';
import { slideSize } from '@difm/contracts';
import type { OpenSlideCapture } from '@difm/documents';

type Cdp = (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>;
type RenderPage = { send: Cdp; close: () => Promise<void>; screenshot?: () => Promise<Uint8Array>; print?: () => Promise<Uint8Array> };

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

async function electronPage(scale: number): Promise<RenderPage> {
  const { BrowserWindow } = await import('electron');
  // capturePage returns the real offscreen surface, not the emulated CDP pixel ratio.
  // Grow the actual surface and zoom its content so CSS still sees a 960 × 540 slide.
  const width = slideSize.width * scale;
  const height = slideSize.height * scale;
  const window = new BrowserWindow({ show: false, frame: false, width, height, minWidth: width, minHeight: height,
    useContentSize: true, enableLargerThanScreen: true, webPreferences: {
    offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'difm-slide-render',
    spellcheck: false, backgroundThrottling: false,
  } });
  const close = async () => { if (!window.isDestroyed()) window.destroy(); };
  try {
    protectWindow(window);
    await window.loadURL('about:blank');
    window.setContentSize(width, height);
    window.webContents.setZoomFactor(scale);
    const cdp = window.webContents.debugger;
    cdp.attach('1.3');
    return {
      send: (method, params) => cdp.sendCommand(method, params) as Promise<Record<string, unknown>>,
      screenshot: async () => (await window.webContents.capturePage()).toPNG(),
      print: () => window.webContents.printToPDF({
        printBackground: true, preferCSSPageSize: false, pageRanges: '1',
        pageSize: { width: slideSize.width / 96, height: slideSize.height / 96 },
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      }),
      close,
    };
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
    let closing: Promise<void> | undefined;
    return { send: (method, params) => session.send(method as never, params as never), close: () => closing ??= browser.close() };
  } catch (error) { await browser.close(); throw error; }
}


function decoded(data: unknown) {
  if (typeof data !== 'string' || !data) throw new Error('Chromium returned no slide data.');
  return new Uint8Array(Buffer.from(data, 'base64'));
}

export const openSlideCapture: OpenSlideCapture = async ({ scale, signal }) => {
  const page = await (process.versions['electron'] ? electronPage(scale) : browserPage());
  const { send, close } = page;
  try {
    signal?.throwIfAborted();
    if (!page.screenshot) await send('Emulation.setDeviceMetricsOverride', { ...slideSize, deviceScaleFactor: scale, mobile: false });
    const tree = await send('Page.getFrameTree') as { frameTree: { frame: { id: string } } };
    return {
      close,
      load: async (html) => {
        await send('Page.setDocumentContent', { frameId: tree.frameTree.frame.id, html });
        await send('Runtime.evaluate', { timeout: 15_000, awaitPromise: true,
          expression: 'Promise.race([Promise.all([document.fonts.ready,...Array.from(document.images, i => i.decode().catch(() => {}))]),new Promise(r => setTimeout(r,5000))]).then(() => true)' });
      },
      screenshot: page.screenshot ?? (async () => decoded((await send('Page.captureScreenshot', { format: 'png',
        clip: { x: 0, y: 0, ...slideSize, scale: 1 }, captureBeyondViewport: true })).data)),
      print: page.print ?? (async () => decoded((await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: false,
        paperWidth: slideSize.width / 96, paperHeight: slideSize.height / 96,
        marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0, pageRanges: '1' })).data)),
    };
  } catch (error) { await close(); throw error; }
};
