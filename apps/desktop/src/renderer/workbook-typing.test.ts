import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import type { EditorSnapshot } from '@difm/contracts';
import { loadWorkbookFixture } from '../../test/workbook/browser.mts';
import type {} from '../../test/workbook/renderer.tsx';

const snapshot: EditorSnapshot = { kind: 'Spreadsheet', title: 'Budget', revision: 1, pending: 0, canUndo: false, charts: [],
  workbook: { format: 'xlsx', worksheets: [{ name: 'Budget', rows: 1, columns: 1, cells: [{ row: 0, column: 0, value: 'a' }] }] } };

test('typing into a cell selected with one click is kept, and opening a sheet takes no focus', { timeout: 90_000 }, async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 960, height: 800 } });
  const patches: unknown[] = [];
  await page.exposeFunction('fixtureOpen', () => snapshot);
  await page.exposeFunction('fixturePatch', (input: unknown) => { patches.push(input); return snapshot; });
  await loadWorkbookFixture(page);
  await page.evaluate(() => {
    const outside = document.body.appendChild(document.createElement('input'));
    outside.id = 'outside';
    outside.focus();
  });
  await page.evaluate((officeId) => window.workbookFixture.mount(officeId), randomUUID());
  await page.waitForTimeout(2_000);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'outside');

  const boxes = await page.locator('.difm-univer-surface canvas').evaluateAll((canvases) => canvases.map((canvas) => canvas.getBoundingClientRect().toJSON() as DOMRect));
  const sheet = boxes.sort((a, b) => b.width * b.height - a.width * a.height)[0]!;
  await page.mouse.click(sheet.x + 180, sheet.y + 30);
  await page.waitForTimeout(500);
  await page.keyboard.type('typed once', { delay: 30 });
  await page.keyboard.press('Enter');

  await page.waitForTimeout(2_000);
  assert.match(JSON.stringify(patches), /typed once/u);
});
