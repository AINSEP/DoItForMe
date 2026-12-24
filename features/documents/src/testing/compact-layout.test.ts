import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test, type TestContext } from 'node:test';
import { chromium } from 'playwright-core';

const pdfCss = fileURLToPath(new URL('../react/pdf/pdf.css', import.meta.url));
const slidesCss = fileURLToPath(new URL('../react/slides/slides.css', import.meta.url));

async function render(context: TestContext, body: string, styles: string[]) {
  const browser = await chromium.launch({ executablePath: process.env.DIFM_CHROMIUM_PATH || process.env.DIFM_TEST_CHROMIUM || chromium.executablePath() });
  context.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(`<style>:root { --space-2: 8px; --space-3: 12px; } * { box-sizing: border-box; } body { font: 14px sans-serif; margin: 0; }</style>${body}`);
  await page.addStyleTag({ path: fileURLToPath(import.meta.resolve('@jini-ai/ui/styles/variables.css')) });
  for (const path of styles) await page.addStyleTag({ path });
  return page;
}

test('Save field stays in view in a short signing sheet', async (context) => {
  const page = await render(context, `
    <div class="difm-viewer-sheet-tab" style="overflow: auto; padding: var(--space-3); width: 380px; height: 150px">
      <form class="difm-sign-form"><div style="height: 300px"></div><div class="difm-pdf-controls"><button>Save field</button></div></form>
    </div>`, [pdfCss]);
  const sheet = await page.locator('.difm-viewer-sheet-tab').boundingBox();
  const save = await page.locator('button').boundingBox();
  assert.ok(sheet && save);
  assert.ok(save.y >= sheet.y && save.y + save.height <= sheet.y + sheet.height);
});

test('the deck toolbar stays on one line while the title is edited', async (context) => {
  // 703px is the toolbar of a 760px window.
  const icons = '<button class="difm-icon-button" style="width: 32px; height: 32px"></button>';
  const page = await render(context, `
    <header class="difm-slide-toolbar" style="width: 703px">
      <div class="difm-slide-toolbar-title">${icons}
        <form class="difm-slide-inline-title"><input value="A long enough deck title to edit"><div class="difm-slide-actions">${icons}${icons}</div></form>
      ${icons}</div>
      <div class="difm-slide-actions"><div style="width: 400px; height: 32px"></div></div>
    </header>`, [slidesCss]);
  const title = await page.locator('.difm-slide-toolbar > .difm-slide-toolbar-title').boundingBox();
  const actions = await page.locator('.difm-slide-toolbar > .difm-slide-actions').boundingBox();
  assert.ok(title && actions);
  assert.equal(Math.round(title.y + title.height / 2), Math.round(actions.y + actions.height / 2));
});
