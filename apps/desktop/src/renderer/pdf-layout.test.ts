import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

const featureStyles = [
  '../../../../features/documents/src/react/pdf/pdf.css',
  '../../../../features/library-media/src/react/files/viewer-sheet.css',
].map((path) => fileURLToPath(new URL(path, import.meta.url)));

test('the signing sheet preserves PDF width and both page edges are reachable at 125% and 150%', async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.DIFM_TEST_CHROMIUM || chromium.executablePath() });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(`
    <style>
      :root { --border-width: 1px; }
      main { display: flex; width: 640px; height: 480px; }
    </style>
    <main class="difm-pdf-document">
      <div class="difm-viewer-sheet-layout" style="--viewer-sheet-size: 180px">
        <div class="difm-pdf-viewer">
          <div class="difm-pdf-stage" style="--pdf-scale: 1">
            <div class="difm-pdf-pages"><div class="difm-pdf-paper"></div></div>
          </div>
        </div>
        <aside class="difm-viewer-sheet" data-open="false">Fields / Signers / Sign</aside>
      </div>
    </main>`);
  await page.addStyleTag({ path: fileURLToPath(import.meta.resolve('@jini-ai/ui/styles/variables.css')) });
  for (const path of featureStyles) await page.addStyleTag({ path });

  const stage = page.locator('.difm-pdf-stage');
  const closed = await stage.boundingBox();
  await page.locator('aside').evaluate((sheet) => sheet.setAttribute('data-open', 'true'));
  const opened = await stage.boundingBox();
  assert.ok(closed && opened);
  assert.equal(opened.width, 640);
  assert.equal(opened.width, closed.width);
  assert.ok(opened.height < closed.height);

  for (const zoom of [1.25, 1.5]) {
    const { width, left, right } = await stage.evaluate((element, scale) => {
      const paper = element.querySelector('.difm-pdf-paper')!;
      element.style.setProperty('--pdf-scale', String(scale));
      element.scrollLeft = 0;
      const left = paper.getBoundingClientRect().left - element.getBoundingClientRect().left;
      element.scrollLeft = element.scrollWidth;
      const right = element.getBoundingClientRect().left + element.clientWidth - paper.getBoundingClientRect().right;
      return { width: paper.getBoundingClientRect().width, left, right };
    }, zoom);
    assert.ok(width > opened.width, `paper overflows at ${zoom * 100}%`);
    assert.equal(left, 16);
    assert.equal(right, 16);
  }
});
