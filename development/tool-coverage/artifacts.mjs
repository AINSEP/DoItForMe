import { readFile, rename, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

export async function publish(file, value) {
  await writeFile(file + '.tmp', JSON.stringify(value), { mode: 0o600 });
  await rename(file + '.tmp', file);
}

export async function waitForJson(file, timeout = 20_000) {
  const until = performance.now() + timeout;
  while (performance.now() < until) {
    try { return JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await delay(20);
  }
  throw new Error('Fixture timed out waiting for ' + file);
}
