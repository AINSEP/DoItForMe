import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { todoTypeId } from '@difm/contracts';
import {
  bindTrackerFile, bindTrackerImport, createTaskService, desktopTaskPluginId, desktopTaskState, parseTodoTracker, todoDefinition,
} from '@difm/tasks/adapters';

test('a Library CSV is read as a CSV tracker source', async () => {
  const read = bindTrackerFile({
    find: () => ({ name: 'tasks.csv', mime: 'text/csv', size: 9 }),
    read: async () => new TextEncoder().encode('Title\nBuy'),
  });
  assert.deepEqual(await read('LIB:00000000-0000-4000-8000-000000000001', { chatId: 'chat' }), { csv: 'Title\nBuy' });
});

test('a To-do CSV header row maps to title, notes, due and status and reports other columns', () => {
  const result = parseTodoTracker({ rows: [
    ['Title', 'Notes', 'Due', 'Status', 'Owner'],
    ['Buy stamps', 'From the post office', '2026-12-20', 'new', 'Alex'],
    ['Plan trip', 'Ferry', 'next week', 'In progress', 'Sam'],
    ['', 'No title', '', '', ''],
  ] });
  assert.deepEqual(result.unknownColumns, ['Owner']);
  assert.equal(result.ignored, 1);
  assert.equal(result.rows.length, 2);
  const [first, second] = result.rows;
  assert.equal(first?.input.title, 'Buy stamps');
  assert.equal(first?.input.fields?.notes, 'From the post office');
  assert.equal(first?.input.due, '2026-12-20');
  assert.equal(first?.input.status, 'new');
  assert.equal(second?.input.status, 'in-progress');
  assert.equal(second?.input.fields?.['due-date'], 'next week');
});

test('a To-do CSV needs a title column and a known status', () => {
  assert.throws(() => parseTodoTracker({ rows: [['Notes'], ['Buy stamps']] }), /title column/u);
  assert.throws(() => parseTodoTracker({ rows: [['Title', 'Status'], ['Buy stamps', 'someday']] }), /Line 2: unknown status "someday"/u);
});

function fixture() {
  const db = new DatabaseSync(':memory:');
  const tasks = createTaskService({ db, pluginState: () => desktopTaskState, changed: () => {}, liveTask: '1' });
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  const tracker = bindTrackerImport({
    tasks,
    packages: { list: () => [], get: ({ id }) => { throw new Error(`No plugin ${id}.`); }, enabled: () => false, effectiveFile: async () => '' },
    call: async () => { throw new Error('A To-do CSV must not call a plugin.'); },
  });
  return { db, tasks, tracker };
}

test('a To-do CSV previews and imports through the tracker commands', async () => {
  const { db, tasks, tracker } = fixture();
  try {
    assert.equal(tracker.available({ typeId: todoTypeId, pluginId: desktopTaskPluginId })?.typeId, todoTypeId);
    const preview = await tracker.preview({
      typeId: todoTypeId, scope: 'agent:chat',
      source: { csv: 'Title,Notes,Due,Status,Owner\nBuy stamps,Post office,2026-12-20,new,Alex\n' },
    });
    assert.deepEqual(preview.unknownColumns, ['Owner']);
    assert.equal(preview.rows.length, 1);
    assert.equal(preview.rows[0]?.title, 'Buy stamps');
    assert.deepEqual(tracker.confirm({ token: preview.token, scope: 'agent:chat' }), { imported: 1, duplicates: 0 });
    const [row] = tasks.list({ typeId: todoTypeId });
    assert.equal(row?.title, 'Buy stamps');
    assert.equal(row?.fields.notes, 'Post office');
    assert.equal(row?.fields['due-date'], '2026-12-20');
  } finally {
    db.close();
  }
});
