import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('opening the viewer sheet preserves the viewer width and reduces its height', async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.DIFM_CHROMIUM_PATH || process.env.DIFM_TEST_CHROMIUM || chromium.executablePath() });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.setContent(`
    <style>
      :root { --border-width: 1px; }
      main { display: flex; width: 640px; height: 480px; }
      .viewer { flex: 1; min-width: 0; min-height: 0; }
    </style>
    <main>
      <div class="difm-viewer-sheet-layout" style="--viewer-sheet-size: 180px">
        <div class="viewer"></div>
        <aside class="difm-viewer-sheet" data-open="false">Fields / Signers / Sign</aside>
      </div>
    </main>`);
  await page.addStyleTag({ path: fileURLToPath(import.meta.resolve('@jini-ai/ui/styles/variables.css')) });
  await page.addStyleTag({ path: fileURLToPath(new URL('../react/files/viewer-sheet.css', import.meta.url)) });

  const viewer = page.locator('.viewer');
  const closed = await viewer.boundingBox();
  await page.locator('aside').evaluate((sheet) => sheet.setAttribute('data-open', 'true'));
  const opened = await viewer.boundingBox();
  assert.ok(closed && opened);
  assert.equal(opened.width, 640);
  assert.equal(opened.width, closed.width);
  assert.ok(opened.height < closed.height);
});
