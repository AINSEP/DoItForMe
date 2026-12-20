import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchBrowser } from './browser.mjs';
import { cloudChromium } from './demo/cloud.mjs';

test('the Cloud Chromium override takes precedence over the legacy eval path', async (t) => {
  const key = 'DIFM_CHROMIUM_PATH';
  const previous = process.env[key];
  const configured = '/nonexistent/difm-configured-chromium';
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  });
  process.env[key] = configured;

  await assert.rejects(
    launchBrowser({ executable: '/nonexistent/difm-legacy-chromium' }),
    { message: /executable doesn't exist at \/nonexistent\/difm-configured-chromium/u },
  );
});

test('the Cloud fixture validates the same Chromium override used for launch', (t) => {
  const configured = '/nonexistent/difm-configured-chromium';
  const previous = process.env.DIFM_CHROMIUM_PATH;
  t.after(() => {
    if (previous === undefined) delete process.env.DIFM_CHROMIUM_PATH;
    else process.env.DIFM_CHROMIUM_PATH = previous;
  });
  process.env.DIFM_CHROMIUM_PATH = configured;
  assert.throws(() => cloudChromium('/nonexistent/difm-legacy-chromium'), { code: 'ENOENT', path: configured });
});
