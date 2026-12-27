import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, type TestContext } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { embeddedCommand } from '@difm/contracts';
import { bindEmbeddedEditors } from './embedded.ts';

function store(test: TestContext, component: 'Document' | 'Spreadsheet') {
  const folder = mkdtempSync(join(tmpdir(), 'difm-editor-undo-'));
  const open: DatabaseSync[] = [];
  test.after(() => {
    for (const db of open) if (db.isOpen) db.close();
    rmSync(folder, { recursive: true, force: true });
  });
  const unused = () => assert.fail('Unexpected port call');
  return () => {
    for (const db of open) if (db.isOpen) db.close();
    const db = new DatabaseSync(join(folder, 'app.db'));
    open.push(db);
    return bindEmbeddedEditors({
      db, changed: () => {}, store: { get: unused, list: unused },
      files: { read: unused, validateDocx: unused },
      requireLibraryItem: unused, findLibraryItem: unused,
      officeDocuments: { openWorkbook: unused, originalWorkbook: unused,
        emptyWorksheet: () => ({ name: 'Sheet1', rows: 20, columns: 5, cells: [] }) },
      notes: { get: unused, update: unused, changed: unused, text: unused, image: unused },
      bindOfficeCatalog: () => ({
        block: () => ({ key: 'item', title: 'Item', component }),
        ensure: unused, get: unused, find: unused, touch: () => {}, request: unused, createDocument: unused,
      }),
    });
  };
}

const address = { id: 'item' };

it('undo restores the exact content from before an AI document edit, also after a restart', async (test) => {
  const reopen = store(test, 'Document');
  const editors = reopen();
  const mine = await editors.execute({ address, revision: 1, patch: { op: 'doc.edit', html: '<p>My <strong>own</strong> words</p>' } });
  const ai = await editors.execute({ address, revision: mine.revision, ai: true, patch: { op: 'doc.edit', html: '<p>Rewritten</p>' } });
  assert.equal(ai.latestEdit, 'AI · doc.edit');
  const restarted = reopen();
  const undone = await restarted.execute({ address, revision: ai.revision, ai: true, patch: { op: 'undo' } });
  assert.equal(undone.kind === 'Document' && undone.html, '<p>My <strong>own</strong> words</p>');
  assert.equal(undone.pending, 0);
});

it('undo restores the exact cells from before an AI sheet edit, also after a restart', async (test) => {
  const reopen = store(test, 'Spreadsheet');
  const editors = reopen();
  const mine = await editors.execute({ address, revision: 1, patch: { op: 'sheet.set_range', range: 'A1', values: [['Rent']] } });
  const ai = await editors.execute({ address, revision: mine.revision, ai: true, patch: { op: 'sheet.set_range', range: 'A1:B1', values: [['Food', 12]] } });
  const restarted = reopen();
  const undone = await restarted.execute({ address, revision: ai.revision, ai: true, patch: { op: 'undo' } });
  assert.ok(mine.kind === 'Spreadsheet' && undone.kind === 'Spreadsheet');
  assert.deepEqual(undone.workbook, mine.workbook);
});

it('undo is refused when someone edited since that revision, and keeps their edit', async (test) => {
  const editors = store(test, 'Document')();
  const ai = await editors.execute({ address, revision: 1, ai: true, patch: { op: 'doc.edit', html: '<p>Draft</p>' } });
  const accepted = await editors.execute({ address, revision: ai.revision, patch: { op: 'accept' } });
  await editors.execute({ address, revision: accepted.revision, patch: { op: 'doc.edit', html: '<p>Typed since</p>' } });
  await assert.rejects(editors.execute({ address, revision: ai.revision, ai: true, patch: { op: 'undo' } }), /editor changed/i);
  const { snapshot } = await editors.open(address);
  assert.equal(snapshot.kind === 'Document' && snapshot.html, '<p>Typed since</p>');
});

it('a sheet edit reads the stored workbook once, copies it once and serializes only the new one', async (test) => {
  const editors = store(test, 'Spreadsheet')();
  const first = await editors.execute({ address, revision: 1, patch: { op: 'sheet.set_range', range: 'A1', values: [['Rent']] } });
  const workbook = (value: unknown) => typeof value === 'object' && value !== null && 'workbook' in value;
  const parse = test.mock.method(JSON, 'parse');
  const stringify = test.mock.method(JSON, 'stringify');
  const clone = test.mock.method(globalThis, 'structuredClone');
  const second = await editors.execute({ address, revision: first.revision, patch: { op: 'sheet.set_range', range: 'B1', values: [[12]] } });
  const parsed = parse.mock.calls.filter(({ result }) => workbook(result)).length;
  const serialized = stringify.mock.calls.filter(({ arguments: [value] }) => workbook(value)).length;
  const copied = clone.mock.calls.filter(({ arguments: [value] }) => workbook(value)).length;
  test.mock.restoreAll();
  // Jini's patchWorkbook always copies the workbook before editing it and offers no in-place edit.
  assert.equal(copied, 1);
  assert.equal(parsed, 1);
  assert.equal(serialized, 1);
  assert.equal(second.revision, first.revision + 1);
  assert.deepEqual(second, (await editors.open(address)).snapshot);
});

it('appending to a 10,000-row sheet preserves earlier data and can be undone', async (test) => {
  const editors = store(test, 'Spreadsheet')();
  const values = Array.from({ length: 500 }, (_, row) => [row]);
  let revision = 1;
  for (let start = 1; start <= 10_000; start += values.length) {
    const next = await editors.execute({ address, revision,
      patch: { op: 'sheet.set_range', range: `A${start}`, values } });
    revision = next.revision;
  }
  const { snapshot: before } = await editors.open(address);
  const appended = await editors.execute({ address, revision, patch: { op: 'sheet.add_rows', values: [[10_000, null]] } });
  assert.ok(before.kind === 'Spreadsheet' && appended.kind === 'Spreadsheet');
  const [original] = before.workbook.worksheets;
  const [result] = appended.workbook.worksheets;
  assert.deepEqual(result?.cells.slice(0, 10_000), original?.cells);
  assert.deepEqual(result?.cells.at(-1), { row: 10_000, column: 0, value: 10_000 });
  assert.deepEqual([result?.rows, result?.columns], [10_001, original?.columns]);
  const undone = await editors.execute({ address, revision: appended.revision, patch: { op: 'undo' } });
  assert.ok(undone.kind === 'Spreadsheet');
  assert.deepEqual(undone.workbook, before.workbook);
});


it('native editor patches cannot delete a worksheet', async (test) => {
  const editors = store(test, 'Spreadsheet')();
  const before = await editors.execute({ address, revision: 1, patch: { op: 'sheet.add_sheet', name: 'Archive' } });
  const input = { ...address, type: 'editorPatch', revision: before.revision,
    patch: { op: 'sheet.manage_sheet', action: 'delete', sheet: 'Archive' } } as const;
  assert.equal(embeddedCommand.safeParse(input).success, false);
  await assert.rejects(editors.request(input), /approved worksheet deletion/u);
  assert.deepEqual((await editors.open(address)).snapshot, before);
});
