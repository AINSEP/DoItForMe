import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import { builtInChromiumPath, launchChromium } from './playwright.ts';

const require = createRequire(import.meta.url);
const loaded = () => Object.keys(require.cache).some((file) => /node_modules[\\/]playwright-core[\\/]/u.test(file));

it('discovers Chromium without loading Playwright on the main thread, and rejects a failed launch', async () => {
  delete process.env['DIFM_CHROMIUM_PATH']; // it would override the missing path below
  assert.equal(loaded(), false);
  assert.equal(await builtInChromiumPath('/missing/chromium'), undefined);
  await builtInChromiumPath();
  assert.equal(loaded(), false);
  await assert.rejects(launchChromium({ executablePath: '/missing/chromium' }));
  assert.equal(loaded(), true);
});
