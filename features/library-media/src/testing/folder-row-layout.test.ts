import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('a Folders rename error makes its row taller and stays inside it', async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.DIFM_CHROMIUM_PATH || process.env.DIFM_TEST_CHROMIUM || chromium.executablePath() });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(`
    <div style="width: 640px; position: relative">
      <div class="difm-folders-virtual-row" style="min-height: 34px">
        <div class="difm-folders-row">
          <form class="difm-card-details-name"><input><p class="difm-card-details-error">Could not connect. Check your connection and try again.</p></form>
        </div>
      </div>
    </div>`);
  await page.addStyleTag({ path: fileURLToPath(import.meta.resolve('@jini-ai/ui/styles/variables.css')) });
  await page.addStyleTag({ path: fileURLToPath(new URL('../react/files/files.css', import.meta.url)) });
  await page.addStyleTag({ path: fileURLToPath(new URL('../react/files/card-actions.css', import.meta.url)) });
  const row = await page.locator('.difm-folders-virtual-row').boundingBox();
  const error = await page.locator('.difm-card-details-error').boundingBox();
  assert.ok(row && error);
  assert.ok(row.height > 34);
  assert.ok(error.y + error.height <= row.y + row.height, 'the error does not reach the next row');
});
