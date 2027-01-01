import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function publish(file, value) {
  await writeFile(file + '.tmp', JSON.stringify(value), { mode: 0o600 });
  await rename(file + '.tmp', file);
}

export async function captureFailure(page, directory, label) {
  if (!page || !directory) return;
  const screenshots = join(directory, 'screenshots');
  try {
    await mkdir(screenshots, { recursive: true });
    await page.screenshot({ path: join(screenshots, label + '.png'), timeout: 5000 });
  } catch (error) {
    console.warn('Could not capture fixture screenshot for ' + label + ': ' + error.message);
  }
}

export async function waitForJson(file, timeout = 20_000) {
  const until = performance.now() + timeout;
  // A ranking run exchanges thousands of files. Check fast replies promptly and back off for longer operations.
  let interval = 2;
  while (performance.now() < until) {
    try { return JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await delay(interval);
    interval = Math.min(20, interval * 2);
  }
  throw new Error('Fixture timed out waiting for ' + file);
}
