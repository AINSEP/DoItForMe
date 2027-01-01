import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
const file = (name) => readFile(new URL('./fixtures/' + name, import.meta.url), 'utf8');

async function checkCsv(invoke) {
  const { reference } = await invoke('library.import', { name: 'todos.csv', content: await file('todos.csv') });
  const input = { format: 'csv', reference };
  const preview = await invoke('task.importTodos', input);
  assert.equal(preview.count, 3);
  assert.deepEqual(preview.columns, ['title', 'notes', 'due', 'done', 'priority']);
  assert.deepEqual(preview.ignoredColumns, ['Tags']);
  assert.deepEqual(preview.skipped.map(({ row }) => row), [3]);
  assert.deepEqual(preview.ignoredCells, [
    { line: 7, column: 'Done', value: 'maybe' },
    { line: 8, column: 'Priority', value: 'urgent' },
  ]);
  assert.match(preview.skipped[0].reason, /title/u);
  assert.equal(preview.duplicates[0].firstRow, 2);
  assert.equal((await invoke('task.list', { query: 'Buy stamps' })).total, 0);
  const save = () => invoke('task.importTodos', { ...input, mode: 'import' });
  const { created } = await save();
  assert.equal(created.length, 3);
  for (const { id } of created.slice(1)) {
    const { task } = await invoke('task.get', { id });
    assert.equal(task.status, 'new');
    assert.equal(task.fields.priority, undefined);
  }
  const { task } = await invoke('task.get', { id: created[0].id });
  assert.equal(task.status, 'done');
  assert.deepEqual(task.fields, { notes: 'Red; blue\nand green', priority: 'high', 'due-date': '2030-05-02' });
  const repeated = await save();
  assert.equal(repeated.created.length, 0);
  assert.deepEqual(repeated.duplicates.map(({ id }) => id), [task.id, task.id, created[1].id, created[2].id]);
}

test('Find, preview and import To-dos from a Library CSV and pasted Markdown', ['task.importTodos'], async () => {
  const fixture = await createFixture();
  try {
    await fixture.turn(async ({ call }) => {
      const invoke = (toolId, input) => call('execute_delegated_tool', { toolId, input });
      for (const query of ['import tasks', 'import To-dos from CSV', 'Markdown checklist']) {
        const hits = await call('search_tools', { query, limit: 3 });
        assert.ok(hits.some(({ id }) => id === 'task.importTodos'), query);
      }
      await checkCsv(invoke);
      const limits = await invoke('task.importTodos', { format: 'csv',
        text: ['Title,Notes', 'A'.repeat(120) + ',' + 'n'.repeat(4000), 'B'.repeat(121), 'Long,' + 'n'.repeat(4001)].join('\n') });
      assert.equal(limits.count, 1);
      assert.deepEqual(limits.skipped.map(({ row }) => row), [3, 4]);
      assert.match(limits.skipped[1].reason, /notes/u);
      const text = await file('todos.md');
      const saved = await invoke('task.importTodos', { format: 'markdown', mode: 'import', text });
      assert.equal(saved.created.length, 4);
      const get = (index) => invoke('task.get', { id: saved.created[index].id });
      assert.equal((await get(1)).task.status, 'done');
      assert.equal((await get(2)).task.fields.notes, 'Pack parcel / Print label');
      assert.equal((await get(3)).task.fields.notes, undefined);
    });
  } finally { await fixture.close(); }
});

test('CSV preview and import recognize a task saved with blank editor fields', ['task.importTodos'], async () => {
  const fixture = await createFixture();
  const { page } = fixture;
  try {
    await fixture.turn(async ({ call }) => {
      await call('execute_delegated_tool', { toolId: 'task.open', input: { typeId: 'to-do' } });
    });
    await page.getByRole('button', { name: 'New task', exact: true }).click();
    const title = 'Collect "mail", 北門';
    await page.locator('input[name="title"]').fill(title);
    await page.getByRole('button', { name: 'Create task', exact: true }).click();
    await page.locator('input[name="title"]').waitFor({ state: 'hidden' });
    await page.reload();
    await fixture.turn(async ({ call }) => {
      const invoke = (toolId, input) => call('execute_delegated_tool', { toolId, input });
      const query = { query: title, typeId: 'to-do' };
      const { rows } = await invoke('task.list', query);
      assert.equal(rows.length, 1);
      const text = '\uFEFFTitle,Notes,Due Date,Priority\r\n"Collect ""mail"", 北門",,,\r\n"Collect ""mail"", 北門",,2030-05-01,';
      const preview = await invoke('task.importTodos', { format: 'csv', text });
      const saved = await invoke('task.importTodos', { format: 'csv', text, mode: 'import' });
      assert.deepEqual([preview.count, saved.created.length, (await invoke('task.list', query)).total], [1, 1, 2]);
      for (const result of [preview, saved]) {
        assert.deepEqual(result.duplicates.map(({ row, id }) => [row, id]), [[2, rows[0].id]]);
      }
      assert.equal(saved.created[0].row, 3);
    });
  } finally { await fixture.close(); }
});
