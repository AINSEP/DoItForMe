import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { loadWorkbookFixture } from '../../../../apps/desktop/test/workbook/browser.mts';
import { chromiumPath } from './chromium.mjs';
import { buildEmbeddedTools } from '../../../../apps/desktop/src/main/composition/bridges/views-embedded-tools.ts';
import { bindEmbeddedEditors } from '../../../../features/views-design/src/adapters/views/embedded.ts';
import { readRange } from '../../../../features/views-design/src/adapters/views/embedded-sheets.ts';
import { CommandRegistry, type Caller } from '../../../../packages/commands/dist/index.js';

test('a Sheets write saves Expenses!B6 and selects that worksheet and cell in the mounted editor', { timeout: 60_000 }, async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const id = randomUUID();
  const chat = randomUUID();
  const officeItem = { id, title: 'Budget', kind: 'Spreadsheet' } as const;
  const makeCell = (row: number, value: number) => ({ row, column: 1, value });
  let changed = 0;
  const editors = bindEmbeddedEditors({ db, changed: () => { changed++; },
    bindOfficeCatalog: () => ({ block: () => ({ key: id, component: 'Spreadsheet', title: 'Budget', reference: 'LIB:' + id }),
      get: () => officeItem, touch: () => {} }),
    officeDocuments: { openWorkbook: async () => ({ format: 'xlsx', worksheets: [
      { name: 'Summary', rows: 6, columns: 2, cells: [makeCell(5, 999)] },
      { name: 'Expenses', rows: 6, columns: 2, cells: [25, 30, 20, 30].map((value, index) => makeCell(index + 1, value)) },
    ] }) },
  } as unknown as Parameters<typeof bindEmbeddedEditors>[0]);
  const registry = new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => assert.fail('Local writes do not require approval.') });
  const setRange = buildEmbeddedTools({ editors, scopeForRun: () => ({ libraryChatId: chat, activeOfficeId: id }) } as unknown as Parameters<typeof buildEmbeddedTools>[0])
    .find(({ info }) => info.id === 'sheet.set_range');
  assert.ok(setRange);
  registry.register(setRange);

  const browser = await chromium.launch({ executablePath: chromiumPath });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.exposeFunction('fixtureOpen', (address) => editors.request({ type: 'editorOpen', ...address }));
  await loadWorkbookFixture(page);
  await page.evaluate((officeId) => window.workbookFixture.mount(officeId), id);
  await page.waitForFunction(() => window.workbookFixture.mounts() === 1);
  assert.equal((await page.evaluate(() => window.workbookFixture.state())).selection?.sheet, 'Summary');

  const { snapshot: before } = await editors.open({ id });
  const caller = { actor: 'agent', origin: 'ai-run', scope: chat, turn: randomUUID(),
    tool: { context: { principal: { id: 'desktop-operator' }, run: { id: randomUUID() }, signal: new AbortController().signal } } } as const;
  await registry.invoke('sheet.set_range', { officeId: id, revision: before.revision, sheet: 'Expenses', range: 'B6',
    values: [[{ formula: '=SUM(B2:B5)' }]] }, caller);
  const { snapshot } = await editors.open({ id });
  assert.equal(snapshot.kind, 'Spreadsheet');
  assert.deepEqual(readRange(snapshot, 'Expenses', 'B6').values, [[{ formula: '=SUM(B2:B5)', value: 105 }]]);
  assert.deepEqual(readRange(snapshot, 'Summary', 'B6').values, [[999]]);
  assert.equal(changed, 1);
  await page.evaluate(() => window.workbookFixture.refresh());
  await page.waitForFunction(() => window.workbookFixture.mounts() === 2);
  const state = await page.evaluate(() => window.workbookFixture.state());
  assert.equal(state.selection?.sheet, 'Expenses');
  assert.equal(state.selection?.range, 'B6');
  assert.deepEqual(state.published, { id, node: undefined, kind: 'sheet', title: 'Budget', sheet: 'Expenses', range: 'B6' });
});
