import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { desktopTaskState, todoDefinition } from '../action-items/todo.ts';
import { desktopTaskPluginId } from '../../core/desktop-task.ts';
import { taskCreateInput, taskTypeDefinition, taskUpdateInput } from '@difm/contracts';
import { bindTaskQuery } from '../../core/page-query.ts';
import { bindScheduledPrompt } from '../schedule/run-prompt.ts';
import { readTaskProgress } from '../../core/task-runner-context.ts';
import { taskReadiness } from '../../core/readiness.ts';
import { eventLinksDdl } from '../event-links/testing/event-links-ddl.ts';
import { createTaskService } from './service.ts';

function fixture(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE trashed_tasks (id TEXT PRIMARY KEY)');
  db.exec(eventLinksDdl);
  let hiddenTypeEnabled = true;
  db.exec('CREATE TABLE purged_tasks (id TEXT PRIMARY KEY)');
  const open = () => createTaskService({ db, changed: () => {}, pluginState: ({ id }) => id === desktopTaskPluginId
    ? desktopTaskState : { enabled: hiddenTypeEnabled, taskTypeIds: ['other'] },
    purgedTask: 'EXISTS (SELECT 1 FROM purged_tasks WHERE purged_tasks.id = dependency_id)',
    liveTask: 'NOT EXISTS (SELECT 1 FROM trashed_tasks WHERE trashed_tasks.id = tasks.id)' });
  const tasks = open();
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  const create = (title: string, dependencyIds?: string[]) =>
    tasks.create({ input: { title, dependencyIds, typeId: todoDefinition.id }, actor: 'user' });
  return { db, tasks, create, open, disableOther: () => { hiddenTypeEnabled = false; } };
}

test('dependency updates refuse loops, self links and missing targets atomically', (t) => {
  const { tasks, create } = fixture(t);
  const first = create('First');
  const second = create('Second', [first.id]);
  const third = create('Third', [second.id]);
  const update = (dependencyIds: string[]) =>
    tasks.update({ input: { id: first.id, title: 'Changed', dependencyIds }, actor: 'user' });
  const missing = randomUUID();
  assert.throws(() => update([third.id]), (error: Error) => error.message.includes(third.id) && error.message.includes('loop'));
  assert.throws(() => update([first.id]), /itself/u);
  assert.throws(() => update([missing]), (error: Error) => error.message.includes(missing));
  assert.deepEqual(tasks.detail(first).task, first);
  assert.deepEqual(tasks.detail(second).task.waitsFor?.map(({ id }) => id), [first.id]);
});

test('prerequisite completion, Trash, restore, reopen and purge preserve the dependency rule', (t) => {
  const { db, tasks, create, open } = fixture(t);
  const first = create('First');
  const second = create('Second', [first.id]);
  const ready = () => taskReadiness(tasks.detail(second).task).ready;
  const status = (value: 'new' | 'done') => tasks.update({ input: { id: first.id, status: value }, actor: 'user' });
  assert.equal(ready(), false);
  status('done');
  assert.equal(ready(), true);
  db.prepare('INSERT INTO trashed_tasks VALUES (?)').run(first.id);
  assert.equal(ready(), false);
  db.prepare('DELETE FROM trashed_tasks WHERE id = ?').run(first.id);
  assert.equal(ready(), true);
  status('new');
  assert.equal(ready(), false);
  db.prepare('DELETE FROM tasks WHERE id = ?').run(first.id);
  assert.deepEqual(open().detail(second).task.waitsFor, [{ id: first.id, title: null, status: null, unavailable: 'removed' }]);
  const expected = tasks.update({ input: { id: second.id, dependencyIds: [] }, actor: 'user' });
  assert.equal(taskReadiness(expected).ready, true);
});

test('dependency schema opens a populated database without the link table twice', () => {
  using db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE task_types (id TEXT PRIMARY KEY, plugin_id TEXT NOT NULL, definition TEXT NOT NULL) STRICT;
    CREATE TABLE tasks (id TEXT PRIMARY KEY, type_id TEXT NOT NULL REFERENCES task_types(id),
      title TEXT NOT NULL, status TEXT NOT NULL, fields TEXT NOT NULL, source_url TEXT, reason TEXT, evidence TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;`);
  db.prepare('INSERT INTO task_types VALUES (?, ?, ?)').run(todoDefinition.id, desktopTaskPluginId, JSON.stringify(todoDefinition));
  const id = randomUUID();
  const at = '2026-12-01T00:00:00.000Z';
  db.prepare('INSERT INTO tasks VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)').run(id, todoDefinition.id, 'Existing', 'new', '{}', at, at);
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name = 'task_dependencies'").get(), undefined);
  db.exec(eventLinksDdl);
  const open = () => createTaskService({ db, changed: () => {}, pluginState: () => desktopTaskState, liveTask: '1' });
  const first = open();
  const task = first.detail({ id }).task;
  assert.equal(task.title, 'Existing');
  assert.equal(task.updatedAt, at);
  assert.deepEqual(task.waitsFor, []);
  const added = first.create({ input: { title: 'Dependent', typeId: todoDefinition.id, dependencyIds: [id] }, actor: 'user' });
  const second = open();
  assert.deepEqual(second.detail({ id }).task, task);
  assert.deepEqual(second.detail(added).task, added);
});

test('readiness filters before paging and only a person can start a waiting task', (t) => {
  const { tasks, create } = fixture(t);
  const first = create('First');
  const second = create('Second', [first.id]);
  assert.deepEqual(tasks.list({ readiness: 'waiting', limit: 1 }).map(({ id }) => id), [second.id]);
  assert.deepEqual(tasks.list({ readiness: 'ready', limit: 1 }).map(({ id }) => id), [first.id]);
  assert.throws(() => tasks.runner.start({ id: second.id, engine: 'fixture', actor: 'agent' }),
    /waiting for unfinished prerequisites\. Read it with task\.get/u);
  assert.deepEqual(tasks.detail(second).task.waitsFor?.map(({ id }) => id), [first.id]);
  assert.equal(tasks.runner.view(second).attempt, null);
  assert.equal(tasks.runner.start({ id: second.id, engine: 'fixture', actor: 'user' }).state, 'running');
});

test('only the last prerequisite completion records readiness, including runner and manual completions', (t) => {
  const { tasks, create } = fixture(t);
  const first = create('First');
  const second = create('Second');
  const dependent = create('Dependent', [first.id, second.id]);
  const readyEvents = () => tasks.detail(dependent).events.filter(({ message }) =>
    message === 'All prerequisites are done. This task is ready.');
  const setStatus = (id: string, status: 'new' | 'done') => tasks.update({ input: { id, status }, actor: 'user' });
  setStatus(first.id, 'done');
  assert.equal(readyEvents().length, 0);
  const claim = tasks.runner.start({ id: second.id, engine: 'fixture' });
  const step = tasks.runner.active(claim);
  assert.ok(step);
  tasks.runner.complete({ ...claim, key: step.key, version: step.attempt, outcome: 'done', notes: '' });
  assert.equal(readyEvents().length, 1);
  setStatus(second.id, 'done');
  assert.equal(readyEvents().length, 1);
  setStatus(second.id, 'new');
  assert.equal(taskReadiness(tasks.detail(dependent).task).ready, false);
  setStatus(second.id, 'done');
  assert.equal(readyEvents().length, 2);
  assert.equal(tasks.runner.view(dependent).attempt, null);
});

test('assistant prerequisite context hides titles for disabled types and deleted records', (t) => {
  const { db, tasks, create, disableOther } = fixture(t);
  tasks.types.register({ pluginId: 'other-plugin', definitions: [taskTypeDefinition.parse({
    id: 'other', name: 'Other', plural: 'Others', fields: [],
  })] });
  const hidden = tasks.create({ actor: 'user', input: { typeId: 'other', title: 'Hidden type title' } });
  const trashed = create('Title in Trash');
  const purged = create('Permanently deleted title');
  const dependent = create('Dependent', [hidden.id, trashed.id, purged.id]);
  disableOther();
  db.prepare('INSERT INTO trashed_tasks VALUES (?)').run(trashed.id);
  db.prepare('INSERT INTO purged_tasks VALUES (?)').run(purged.id);
  db.prepare('DELETE FROM tasks WHERE id = ?').run(purged.id);
  const list = bindTaskQuery(tasks)({ query: 'Dependent' }, { actor: 'agent' });
  const progress = readTaskProgress({ id: dependent.id, tasks });
  const links = progress.task.waitsFor;
  assert.ok(links);
  assert.deepEqual(list.rows[0]?.waitsFor, links);
  assert.deepEqual(Object.fromEntries(links.map(({ id, unavailable }) => [id, unavailable])),
    { [hidden.id]: 'unavailable', [trashed.id]: 'trash', [purged.id]: 'purged' });
  assert.ok(links.every(({ title, status }) => title === null && status === null));
});

test('the assistant can edit only prerequisites after an attempt finishes or is interrupted', (t) => {
  const { tasks, create } = fixture(t);
  const prerequisite = create('Prerequisite');
  for (const interrupted of [true, false]) {
    const task = create('Dependent');
    const input = { id: task.id, dependencyIds: [prerequisite.id] };
    const claim = tasks.runner.start({ id: task.id, engine: 'fixture' });
    assert.throws(() => tasks.update({ input, actor: 'agent' }), /runner/u);
    if (interrupted) tasks.runner.finish({ ...claim, interrupted, notes: 'Run ended.' });
    else {
      const step = tasks.runner.active(claim)!;
      tasks.runner.complete({ ...claim, key: step.key, version: step.attempt, outcome: 'done', notes: '' });
    }
    assert.throws(() => tasks.update({ input: { ...input, title: 'Different' }, actor: 'agent' }), /runner/u);
    assert.deepEqual(tasks.update({ input, actor: 'agent' }).waitsFor?.map(({ id }) => id), [prerequisite.id]);
  }
});

test('a scheduled prompt checks prerequisites before dispatch and before creating a task', async (t) => {
  const { tasks, create } = fixture(t);
  const prerequisite = create('Prerequisite');
  const template = create('Template', [prerequisite.id]);
  let calls = 0;
  const runPrompt = bindScheduledPrompt({ tasks, watch: {} as never, runEngine: async () => {
    calls += 1;
    return 'Generated draft';
  } });
  const input = { engine: 'fixture', templateId: template.id, prompt: 'Prepare a draft' };
  const context = { runId: 'run', scheduleId: 'schedule', signal: new AbortController().signal,
    limits: { timeMs: 1_000, tokens: 1_000, costMicros: 0 }, reserve: () => {}, check: () => {}, record: () => {} };
  await assert.rejects(runPrompt({ input, context }), /waiting for prerequisites/iu);
  assert.equal(calls, 0);
  const update = (status: 'done' | 'new') => tasks.update({ input: { id: prerequisite.id, status }, actor: 'user' });
  update('done');
  const stale = await runPrompt({ input, context });
  update('new');
  assert.throws(() => stale.commit?.(), /waiting for prerequisites/iu);
  assert.equal(tasks.list({}).length, 2);
  update('done');
  const fresh = await runPrompt({ input, context });
  fresh.commit?.();
  const [generated] = tasks.list({ query: 'Template' });
  assert.ok(generated && generated.id !== template.id);
  assert.deepEqual(generated.waitsFor, []);
});

test('dependency limits and duplicate errors apply to create and update', (t) => {
  const { tasks, create } = fixture(t);
  const prerequisite = create('Prerequisite');
  const task = create('Dependent');
  const dependencyIds = [prerequisite.id, prerequisite.id];
  const duplicate = { id: task.id, dependencyIds };
  assert.throws(() => taskCreateInput.parse({ title: 'Dependent', dependencyIds }), /duplicate prerequisite/iu);
  assert.throws(() => taskUpdateInput.parse(duplicate), /duplicate prerequisite/iu);
  assert.throws(() => tasks.update({ input: duplicate, actor: 'user' }), /duplicate prerequisite/iu);
  const oversized = { id: task.id, dependencyIds: Array.from({ length: 51 }, randomUUID) };
  assert.throws(() => taskUpdateInput.parse(oversized), /at most 50/iu);
  assert.throws(() => tasks.update({ input: oversized, actor: 'user' }), /at most 50/iu);
  assert.deepEqual(tasks.detail(task).task, task);
});

test('a page of twenty tasks loads prerequisites with a constant number of queries', (t) => {
  const { db, create, open } = fixture(t);
  const prerequisite = create('Prerequisite');
  db.exec(`WITH RECURSIVE n(i) AS (VALUES (1) UNION ALL SELECT i + 1 FROM n WHERE i < 1000)
    INSERT INTO tasks (id, type_id, title, status, fields, created_at, updated_at)
    SELECT printf('00000000-0000-4000-8000-%012d', i), 'to-do', 'Dependent', 'new', '{}',
      '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z' FROM n`);
  db.prepare(`INSERT INTO task_dependencies SELECT id, ? FROM tasks WHERE title = 'Dependent'`).run(prerequisite.id);
  let reads = 0;
  const prepare = db.prepare.bind(db);
  t.mock.method(db, 'prepare', (sql: string) => {
    const statement = prepare(sql);
    const all = statement.all.bind(statement);
    const get = statement.get.bind(statement);
    t.mock.method(statement, 'all', (...args: Parameters<typeof all>) => { reads += 1; return all(...args); });
    t.mock.method(statement, 'get', (...args: Parameters<typeof get>) => { reads += 1; return get(...args); });
    return statement;
  });
  const tasks = open();
  reads = 0;
  const { rows, total } = tasks.listPage({ readiness: 'waiting', limit: 20, offset: 20, excludeIds: [prerequisite.id] });
  assert.equal(total, 1000);
  assert.equal(rows.length, 20);
  assert.ok(rows.every(({ waitsFor }) => waitsFor?.[0]?.id === prerequisite.id));
  assert.ok(reads <= 3, `expected at most three SQL reads, got ${reads}`);
});
