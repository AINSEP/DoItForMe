import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';

const require = createRequire(import.meta.url);

// playwright-core loads on first browser launch, not at startup or while choosing the browser for a turn.
function chromium() {
  return (require('playwright-core') as typeof import('playwright-core')).chromium;
}

/** The host supplies its existing browser path. This adapter never installs a browser. */
export async function launchChromium(options: { executablePath?: string; timeout?: number; headless?: boolean }) {
  return chromium().launch({ ...options, executablePath: process.env['DIFM_CHROMIUM_PATH'] || options.executablePath });
}

let defaultPath: Promise<string> | undefined;

function readDefaultPath() {
  // Playwright loads its full implementation to get this path. Discover it off the main thread.
  return defaultPath ??= new Promise<string>((resolve, reject) => {
    const worker = new Worker(`
      const { parentPort, workerData } = require('node:worker_threads');
      parentPort.postMessage(require(workerData).chromium.executablePath());
    `, { eval: true, workerData: require.resolve('playwright-core') });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => reject(new Error('Chromium path discovery exited before returning a path.')));
  }).catch((error: unknown) => {
    defaultPath = undefined;
    throw error;
  });
}

export async function builtInChromiumPath(configuredPath?: string) {
  const executablePath = configuredPath ?? await readDefaultPath();
  try {
    await access(executablePath, constants.X_OK);
    return executablePath;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && ['ENOENT', 'EACCES', 'ENOTDIR'].includes(String(error.code))) return undefined;
    throw error;
  }
}
