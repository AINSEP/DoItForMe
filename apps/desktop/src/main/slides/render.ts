import type { OpenSlideCapture } from '@jini-ai/office/slides';
import { createElectronSlideCapture } from '@jini-ai/office/slides/capture-electron';
import { createBrowserSlideCapture } from '@jini-ai/office/slides/capture';

function rethrowChromiumFailure(cause: unknown): never {
  throw new Error('HTML slide capture in browser mode needs an installed Playwright Chromium or DIFM_CHROMIUM_PATH. Use the Electron app to capture without it.', { cause });
}

// Web dev uses an installed bundled Chromium or an explicit path without downloading anything.
const captureInBrowser = createBrowserSlideCapture({ launch: async () => {
  const { launchChromium } = await import('../composition/bridges/extensions-browser.ts');
  return launchChromium({ executablePath: process.env['DIFM_CHROMIUM_PATH'], timeout: 15_000 }).catch(rethrowChromiumFailure);
} });

export const openSlideCapture: OpenSlideCapture = async (input) => {
  if (!process.versions['electron']) return captureInBrowser(input);
  const { BrowserWindow } = await import('electron');
  // The shared capture keeps CSS at 960 × 540 while drawing at the export resolution, waits for a fresh
  // offscreen frame, and injects documents over Chromium's 2 MiB navigation limit into the same window.
  return createElectronSlideCapture(BrowserWindow)(input);
};
