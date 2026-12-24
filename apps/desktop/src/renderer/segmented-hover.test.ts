import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';
import { chromium } from 'playwright-core';

const css = readFileSync(path.join(import.meta.dirname, 'pages/pages.css'), 'utf8');

it('keeps the chosen segment highlighted while the pointer is over it', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(`<style>:root { --surface-2: rgb(240, 240, 240); --seg-active: rgb(255, 255, 255); --muted: gray; --fg: black; }
    ${css}</style><div class="jini-seg-control"><button class="jini-seg-btn active" id="chosen">Chosen</button>
    <button class="jini-seg-btn" id="other">Other</button></div>
    <div class="difm-task-view"><button class="difm-button" aria-pressed="true" id="pressed">List</button></div>`);
  const colors = (selector: string) => page.$eval(selector, (element) => {
    const { backgroundColor, color } = getComputedStyle(element);
    return [backgroundColor, color];
  });
  for (const selector of ['#chosen', '#pressed']) {
    await page.hover(selector);
    assert.deepEqual(await colors(selector), ['rgb(255, 255, 255)', 'rgb(0, 0, 0)'], selector);
  }
  await page.hover('#other');
  assert.deepEqual(await colors('#other'), ['rgba(0, 0, 0, 0)', 'rgb(0, 0, 0)']);
});
