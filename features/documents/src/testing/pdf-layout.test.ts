import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('both PDF page edges are reachable at 125% and 150%', async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.DIFM_CHROMIUM_PATH || process.env.DIFM_TEST_CHROMIUM || chromium.executablePath() });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.setContent(`
    <main class="difm-pdf-document" style="width: 640px; height: 300px">
      <div class="difm-pdf-viewer">
        <div class="difm-pdf-stage">
          <div class="difm-pdf-pages"><div class="difm-pdf-paper"></div></div>
        </div>
      </div>
    </main>`);
  await page.addStyleTag({ path: fileURLToPath(import.meta.resolve('@jini-ai/ui/styles/variables.css')) });
  await page.addStyleTag({ path: fileURLToPath(new URL('../react/pdf/pdf.css', import.meta.url)) });

  const stage = page.locator('.difm-pdf-stage');
  for (const zoom of [1.25, 1.5]) {
    const { width, stageWidth, left, right } = await stage.evaluate((element, scale) => {
      const paper = element.querySelector('.difm-pdf-paper')!;
      element.style.setProperty('--pdf-scale', String(scale));
      element.scrollLeft = 0;
      const left = paper.getBoundingClientRect().left - element.getBoundingClientRect().left;
      element.scrollLeft = element.scrollWidth;
      const right = element.getBoundingClientRect().left + element.clientWidth - paper.getBoundingClientRect().right;
      return {
        width: paper.getBoundingClientRect().width,
        stageWidth: element.getBoundingClientRect().width,
        left,
        right,
      };
    }, zoom);
    assert.ok(width > stageWidth, `paper overflows at ${zoom * 100}%`);
    assert.equal(left, 16);
    assert.equal(right, 16);
  }
});
