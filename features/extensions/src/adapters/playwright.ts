import { accessSync, constants } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// playwright-core loads on first use, not at startup. require keeps builtInChromiumPath synchronous.
function chromium() {
  return (require('playwright-core') as typeof import('playwright-core')).chromium;
}

/** The host supplies its existing browser path. This adapter never installs a browser. */
export async function launchChromium(options: { executablePath?: string; timeout?: number; headless?: boolean }) {
  return chromium().launch({ ...options, executablePath: process.env['DIFM_CHROMIUM_PATH'] || options.executablePath });
}

export function builtInChromiumPath(executablePath = chromium().executablePath()) {
  try {
    accessSync(executablePath, constants.X_OK);
    return executablePath;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && ['ENOENT', 'EACCES', 'ENOTDIR'].includes(String(error.code))) return undefined;
    throw error;
  }
}
