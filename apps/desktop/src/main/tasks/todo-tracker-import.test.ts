import { CommandRegistry } from '@difm/commands';
import { randomUUID } from 'node:crypto';
import { registerTodoImport } from '@difm/tasks/tools';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { todoTypeId, type CommandCaller } from '@difm/contracts';
import { desktopTaskPluginId } from '@difm/tasks';
import {
  bindTrackerFile, bindTrackerImport, createTaskService, desktopTaskState, parseTodoTracker, todoDefinition, readTodoTable,
} from '@difm/tasks/adapters';
import { migrateTaskEventLinks } from '../composition/bridges/goals-storage.ts';
import { sqliteClient } from '../sqlite-client.ts';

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

test('a To-do CSV accepts hyphenated status ids and labels', () => {
  const result = parseTodoTracker({ rows: [
    ['Title', 'Status'],
    ['Draft', 'ready-to-submit'],
    ['Chase', 'Follow-up'],
    ['Wait', 'waiting_on_you'],
  ] });
  assert.deepEqual(result.rows.map(({ input }) => input.status), ['ready-to-submit', 'follow-up', 'waiting-on-you']);
});

test('a To-do CSV validates skipped and submitted rows during preview', () => {
  assert.throws(() => parseTodoTracker({ rows: [['Title', 'Status'], ['Skip me', 'skipped']] }),
    /Line 2: give a reason for skipping/u);
  assert.throws(() => parseTodoTracker({ rows: [['Title', 'Status'], ['Submit me', 'submitted']] }),
    /Line 2: provide confirmation evidence for submission/u);
});

test('a To-do CSV carries a reason or evidence for skipped and submitted rows', () => {
  const { rows } = parseTodoTracker({ rows: [
    ['Title', 'Status', 'Reason', 'Evidence'],
    ['Skip me', 'skipped', 'Not eligible', ''],
    ['Submit me', 'submitted', '', 'Reference CF-001'],
  ] });
  assert.equal(rows[0]?.input.reason, 'Not eligible');
  assert.equal(rows[1]?.input.evidence, 'Reference CF-001');
});

test('a To-do CSV reports values over the import limits instead of truncating them', () => {
  assert.throws(() => parseTodoTracker({ rows: [['Title'], ['x'.repeat(121)]] }), /Line 2: title is longer than 120/u);
  assert.throws(() => parseTodoTracker({ rows: [['Title', 'Notes'], ['A', 'x'.repeat(4_001)]] }), /Line 2: notes is longer than 4000/u);
  assert.throws(() => parseTodoTracker({ rows: [['Title', 'Due'], ['A', 'x'.repeat(4_001)]] }), /Line 2: due is longer than 4000/u);
});

async function fixture() {
  const db = new DatabaseSync(':memory:');
  // The task service reads the event-source table, which its own migration creates.
  await migrateTaskEventLinks({ kernel: sqliteKernel({ source: sqliteClient({ db, file: ':memory:' }) }) });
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
  const { db, tasks, tracker } = await fixture();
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

test('a To-do CSV import reports rows that were already tracked at preview', async () => {
  const { db, tracker } = await fixture();
  try {
    const source = { csv: 'Title\nBuy stamps\n' };
    const first = await tracker.preview({ typeId: todoTypeId, scope: 'agent:chat', source });
    tracker.confirm({ token: first.token, scope: 'agent:chat' });
    const again = await tracker.preview({ typeId: todoTypeId, scope: 'agent:chat', source: { csv: source.csv + 'Plan trip\n' } });
    assert.deepEqual(tracker.confirm({ token: again.token, scope: 'agent:chat' }), { imported: 1, duplicates: 1 });
  } finally {
    db.close();
  }
});

test('a To-do CSV confirms a skipped row that carries a reason', async () => {
  const { db, tasks, tracker } = await fixture();
  try {
    const preview = await tracker.preview({
      typeId: todoTypeId, scope: 'agent:chat',
      source: { csv: 'Title,Status,Reason\nOld task,skipped,No longer needed\n' },
    });
    assert.deepEqual(tracker.confirm({ token: preview.token, scope: 'agent:chat' }), { imported: 1, duplicates: 0 });
    const [row] = tasks.list({ typeId: todoTypeId });
    assert.equal(row?.status, 'skipped');
    assert.equal(row?.reason, 'No longer needed');
  } finally {
    db.close();
  }
});

async function previewTodo(source: Parameters<Awaited<ReturnType<typeof fixture>>['tracker']['preview']>[0]['source']) {
  const { db, tracker } = await fixture();
  try {
    const scope = 'agent:chat';
    const preview = await tracker.preview({ typeId: todoTypeId, scope, source });
    return tracker.review({ token: preview.token, scope });
  } finally {
    db.close();
  }
}

test('Markdown preserves a trailing escaped pipe in a cell without an outer border', async () => {
  const { rows } = await previewTodo({ markdown: 'Title | Notes\n--- | ---\nSample | Ends with \\|' });
  assert.equal(rows[0]?.fields?.notes, 'Ends with |');
});

test('Markdown rows keep their physical lines after a preamble and delimiter', async () => {
  const { rows } = await previewTodo({ markdown: 'Tasks\n\nTitle | Status\n--- | ---\nSample | new' });
  assert.equal(rows[0]?.line, 5);
});

test('Markdown status errors use the physical line after the delimiter', async () => {
  await assert.rejects(previewTodo({ markdown: 'Title | Status\n--- | ---\nSample | someday' }),
    /Line 3: unknown status "someday"/u);
});

test('CSV rows keep their starting lines after blanks and multiline cells', async () => {
  const { rows } = await previewTodo({ csv: 'Title,Notes\r\n\r\nFirst,"one\r\ntwo"\r\n\r\nSecond,three' });
  assert.deepEqual(rows.map(({ line }) => line), [3, 6]);
});

test('CSV status errors use the physical line after blanks', async () => {
  await assert.rejects(previewTodo({ csv: 'Title,Status\n\nSample,someday' }),
    /Line 3: unknown status "someday"/u);
});

test('Markdown accepts short aligned delimiters after the header', async () => {
  const { rows } = await previewTodo({ markdown: '| Title | Notes |\n| :- | -: |\n| Sample | Note |' });
  assert.deepEqual(rows.map(({ title }) => title), ['Sample']);
});

test('Markdown preserves a literal dash row after the first data row', async () => {
  const { rows } = await previewTodo({ markdown: '| Title | Notes |\n| --- | --- |\n| Sample | Note |\n| --- | --- |' });
  assert.deepEqual(rows.map(({ title }) => title), ['Sample', '---']);
});

test('CSV rejects unknown statuses even when another row is valid', async () => {
  await assert.rejects(previewTodo({ csv: 'Title,Status\nFirst,new\nSecond,constructor' }),
    { code: 'TRACKER_UNKNOWN_STATUS', message: /Line 3: unknown status "constructor"/u });
});

type Report = { ignoredCells?: { line: number; column: string; value: string }[] };
type Fixture = Awaited<ReturnType<typeof fixture>>;

async function chatImport({ tasks }: Fixture, text: string) {
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
  registerTodoImport({ registry, tasks, readTodoTable, read: async () => assert.fail() });
  const invoke = (mode: string) => registry.invoke('task.importTodos', { format: 'csv', mode, text },
    { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: randomUUID() }) as Promise<Report>;
  const preview = await invoke('preview');
  const result = await invoke('import');
  assert.deepEqual(result.ignoredCells, preview.ignoredCells);
  return preview;
}

async function screenImport({ tracker }: Fixture, csv: string): Promise<Report> {
  const scope = 'screen';
  const preview = await tracker.preview({ typeId: todoTypeId, scope, source: { csv } });
  tracker.confirm({ scope, token: preview.token });
  return preview;
}

async function importCsv(run: typeof screenImport, csv: string) {
  const context = await fixture();
  try {
    const report = await run(context, csv);
    const rows = context.tasks.list({ typeId: todoTypeId }).sort((a, b) => a.title.localeCompare(b.title));
    return { rows, ignored: report.ignoredCells ?? [] };
  } finally { context.db.close(); }
}

const paths = { screen: screenImport, chat: chatImport };
for (const [path, run] of Object.entries(paths)) {
  test(path + ' imports unfamiliar priorities and reports only the unreadable cells', async () => {
    const { rows, ignored } = await importCsv(run, 'Title,Priority,Notes\nA,Medium,keep\nB,P1,also\nC,Urgent,last\nD,High,good\nE,,blank');
    assert.deepEqual(rows.map(row => [row.title, row.fields.priority, row.fields.notes]), [
      ['A', undefined, 'keep'], ['B', undefined, 'also'], ['C', undefined, 'last'], ['D', 'high', 'good'], ['E', undefined, 'blank'],
    ]);
    assert.deepEqual(ignored, ['Medium', 'P1', 'Urgent'].map((value, i) => ({ line: i + 2, column: 'Priority', value })));
  });
}

for (const [path, run] of Object.entries(paths)) {
  for (const column of ['Done', 'Completed', 'Complete', 'Checked']) {
    test(path + ' imports ticks and empty cells and reports a date in ' + column, async () => {
      const { rows, ignored } = await importCsv(run, 'Title,' + column + '\nA,2030-06-01\nB,✓\nC,✔\nD,x\nE,\nF,no');
      assert.deepEqual(rows.map(row => row.status), ['new', 'done', 'done', 'done', 'new', 'new']);
      assert.deepEqual(ignored, [{ line: 2, column, value: '2030-06-01' }]);
    });
  }

  test(path + ' preserves status and fields in a mixed CSV with multiline notes', async () => {
    const { rows, ignored } = await importCsv(run, [
      'Title,Notes,Due Date,Status,Reason,Done,Priority', 'A,"first', 'second",2030-05-02,,,yes,low', '',
      'B,keep,next week,skipped,Not needed,2030-05-01,P1', 'C,,later,,,✓,normal',
    ].join('\n'));
    assert.deepEqual(rows.map(row => [row.title, row.status, row.fields, row.reason]), [
      ['A', 'done', { notes: 'first\nsecond', 'due-date': '2030-05-02', priority: 'low' }, null],
      ['B', 'skipped', { notes: 'keep', 'due-date': 'next week' }, 'Not needed'],
      ['C', 'done', { 'due-date': 'later', priority: 'normal' }, null],
    ]);
    assert.deepEqual(ignored, [{ line: 5, column: 'Done', value: '2030-05-01' }, { line: 5, column: 'Priority', value: 'P1' }]);
  });
}

test('the tracker still rejects checkbox spellings in a separate Status column', async () => {
  await assert.rejects(previewTodo({ csv: 'Title,Status,Done\nFirst,yes,x' }), { code: 'TRACKER_UNKNOWN_STATUS' });
});

test('chat imports an ordinary task without attaching owner-only evidence', async () => {
  const { rows, ignored } = await importCsv(chatImport, 'Title,Evidence\nA,Receipt\nB,');
  assert.deepEqual(rows.map(row => [row.title, row.evidence]), [['A', null], ['B', null]]);
  assert.deepEqual(ignored, [{ line: 2, column: 'Evidence', value: 'Receipt' }]);
});

test('chat does not abort later tasks on a status missing its required reason', async () => {
  const { rows } = await importCsv(chatImport, 'Title,Status\nA,skipped\nB,done');
  assert.deepEqual(rows.map(row => row.title), ['B']);
});

test('a newly recognized DueDate alias cannot displace the tracker Due column', async () => {
  const { rows } = await importCsv(screenImport, 'Title,DueDate,Due\nA,other,2030-05-02');
  assert.equal(rows[0]?.fields['due-date'], '2030-05-02');
});

test('a newly recognized Detail alias cannot displace chat Notes', async () => {
  const { rows } = await importCsv(chatImport, 'Title,Detail,Notes\nA,other,keep');
  assert.equal(rows[0]?.fields.notes, 'keep');
});

for (const [column, run, size] of [
  ['DueDate', screenImport, 4001], ['Detail', chatImport, 4001], ['Reason', chatImport, 16001],
] as const) {
  test('oversized ' + column + ' in a previously ignored column keeps the task', async () => {
    const value = 'v'.repeat(size);
    const { rows, ignored } = await importCsv(run, 'Title,' + column + '\nA,' + value);
    assert.equal(rows[0]?.title, 'A');
    assert.deepEqual(ignored, [{ line: 2, column, value }]);
  });
}

test('an owner-only submission does not stop the remaining chat import', async () => {
  const { rows } = await importCsv(chatImport, 'Title,Status,Evidence\nA,submitted,Receipt\nB,done,');
  assert.deepEqual(rows.map(row => row.title), ['B']);
});

test('a newly recognized State column cannot replace a chat Status', async () => {
  const { rows } = await importCsv(chatImport, 'Title,State,Status\nA,region,done');
  assert.equal(rows[0]?.status, 'done');
});

test('unrecognized State metadata does not discard a chat task', async () => {
  const { rows, ignored } = await importCsv(chatImport, 'Title,State,Done\nA,region,yes');
  assert.equal(rows[0]?.status, 'done');
  assert.deepEqual(ignored, [{ line: 2, column: 'State', value: 'region' }]);
});
