import { slideSize } from '@difm/contracts';
import type { OpenSlideCapture } from '@jini-ai/office/slides';
import { createElectronSlideCapture } from '@jini-ai/office/slides/capture-electron';
import { bindSlideScreenshot, slideReady } from './screenshot-port.ts';

type Cdp = (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>;
type RenderPage = { send: Cdp; close: () => Promise<void> };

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
  if (process.versions['electron']) {
    const { BrowserWindow } = await import('electron');
    // The shared capture keeps CSS at 960 × 540 while drawing at the export resolution, waits for a fresh
    // offscreen frame, and injects documents over Chromium's 2 MiB navigation limit into the same window.
    return createElectronSlideCapture(BrowserWindow)({ scale, signal });
  }
  const { send, close } = await browserPage();
  try {
    signal?.throwIfAborted();
    await send('Emulation.setDeviceMetricsOverride', { ...slideSize, deviceScaleFactor: scale, mobile: false });
    const tree = await send('Page.getFrameTree') as { frameTree: { frame: { id: string } } };
    return {
      close,
      load: async (html) => {
        await send('Page.setDocumentContent', { frameId: tree.frameTree.frame.id, html });
        await send('Runtime.evaluate', { timeout: 15_000, awaitPromise: true, expression: slideReady });
      },
      captureScreenshot: bindSlideScreenshot({ scale, signal, capture: async () => decoded((await send('Page.captureScreenshot', { format: 'png',
        clip: { x: 0, y: 0, ...slideSize, scale: 1 }, captureBeyondViewport: true })).data) }),
      print: async () => decoded((await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: false,
        paperWidth: slideSize.width / 96, paperHeight: slideSize.height / 96,
        marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0, pageRanges: '1' })).data),
    };
  } catch (error) { await close(); throw error; }
};
