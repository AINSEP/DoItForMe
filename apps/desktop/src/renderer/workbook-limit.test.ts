import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { chromium, type Page } from 'playwright-core';
import type { EditorSnapshot } from '@difm/contracts';
import { loadWorkbookFixture } from '../../test/workbook/browser.mts';
import type {} from '../../test/workbook/renderer.tsx';

const id = randomUUID();

/** A workbook whose values alone are past the size a grid can be saved at. */
const rows = 2_100;
const cells = Array.from({ length: rows }, (_, row) => ({ row, column: 0, value: `${row} ${'x'.repeat(3_000)}` }));
const huge: EditorSnapshot = { kind: 'Spreadsheet', title: 'Budget', revision: 1, pending: 0, canUndo: false, charts: [],
  workbook: { format: 'xlsx', worksheets: [{ name: 'Budget', rows, columns: 1, cells }] } };
const unstyled: EditorSnapshot = { ...huge, workbook: { format: 'xlsx',
  worksheets: [{ name: 'Budget', rows: 1, columns: 1, cells: [{ row: 0, column: 0, value: 'a' }] }],
  grid: JSON.stringify({ sheetOrder: ['sheet-0'], custom: { difmStylesOmitted: true },
    sheets: { 'sheet-0': { id: 'sheet-0', name: 'Budget', rowCount: 60, columnCount: 26, cellData: { 0: { 0: { v: 'a' } } } } } }) } };

async function open(t: TestContext, current: () => EditorSnapshot) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 960, height: 800 } });
  const patches: unknown[] = [];
  await page.exposeFunction('fixtureOpen', () => current());
  await page.exposeFunction('fixturePatch', (input: unknown) => { patches.push(input); return current(); });
  await loadWorkbookFixture(page);
  await page.evaluate((officeId) => window.workbookFixture.mount(officeId), id);
  return { page, patches };
}

/** Type into B1, the cell beside the first value. */
async function type(page: Page, text: string) {
  await page.waitForTimeout(2_000);
  // The sheet itself is the largest canvas; the others draw the formula bar and the cell editor.
  const boxes = await page.locator('.difm-univer-surface canvas').evaluateAll((canvases) => canvases.map((canvas) => canvas.getBoundingClientRect().toJSON() as DOMRect));
  const sheet = boxes.sort((a, b) => b.width * b.height - a.width * a.height)[0]!;
  await page.mouse.dblclick(sheet.x + 180, sheet.y + 30);
  await page.waitForTimeout(500);
  await page.keyboard.type(text, { delay: 30 });
  await page.keyboard.press('Enter');
}

async function screenCsv(page: Page) {
  const before = await page.evaluate(() => window.workbookFixture.downloads().length);
  await page.getByRole('button', { name: 'Export workbook' }).click();
  await page.getByText('Export active tab as CSV').click();
  await page.waitForFunction((count) => window.workbookFixture.downloads().length > count, before);
  return page.evaluate(() => window.workbookFixture.downloads().at(-1)!);
}

async function reopen(page: Page, mounts: number) {
  await page.evaluate(() => window.workbookFixture.unmount());
  await page.evaluate((officeId) => window.workbookFixture.mount(officeId), id);
  await page.waitForFunction((count) => window.workbookFixture.mounts() === count, mounts);
}

test('a workbook opened without its styles says so', { timeout: 90_000 }, async (t) => {
  const { page } = await open(t, () => unstyled);
  await page.getByText('too large to load its styles').waitFor();
  assert.equal(await page.getByRole('alert').count(), 0);
});

test('changes too large to save are announced, kept across a reopen and can be taken out', { timeout: 120_000 }, async (t) => {
  let current = huge;
  const { page, patches } = await open(t, () => current);
  await page.getByRole('alert').filter({ hasText: 'changes made here cannot be kept' }).waitFor();
  await type(page, 'typed by hand');
  await page.getByRole('alert').filter({ hasText: 'only on screen' }).waitFor();
  assert.equal(patches.length, 0, 'a grid past the limit must not be sent');
  assert.equal(await page.getByRole('button', { name: 'Retry saving workbook' }).count(), 0);

  await reopen(page, 2);
  await page.getByRole('alert').filter({ hasText: 'only on screen' }).waitFor();
  const kept = await screenCsv(page);
  assert.equal(kept.name, 'Budget - Budget.csv');
  assert.match(kept.text, /,typed by hand\r?\n/u);

  current = { ...huge, revision: 2 };
  await reopen(page, 3);
  await page.getByRole('alert').filter({ hasText: 'A newer version' }).waitFor();
  assert.match((await screenCsv(page)).text, /,typed by hand\r?\n/u);
  await reopen(page, 4);
  await page.getByRole('alert').filter({ hasText: 'changes made here cannot be kept' }).waitFor();
  assert.equal(patches.length, 0);
});
