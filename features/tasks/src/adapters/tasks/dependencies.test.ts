import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { desktopTaskPluginId, desktopTaskState, todoDefinition } from '../action-items/todo.ts';
import { taskReadiness } from '../../core/readiness.ts';
import { createTaskService } from './service.ts';
import { initializeTasks } from './schema.ts';

function fixture(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE trashed_tasks (id TEXT PRIMARY KEY)');
  const open = () => createTaskService({ db, changed: () => {}, pluginState: () => desktopTaskState,
    liveTask: 'NOT EXISTS (SELECT 1 FROM trashed_tasks WHERE trashed_tasks.id = tasks.id)' });
  const tasks = open();
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  const create = (title: string, dependencyIds?: string[]) =>
    tasks.create({ input: { title, dependencyIds, typeId: todoDefinition.id }, actor: 'user' });
  return { db, tasks, create, open };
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
  assert.deepEqual(open().detail(second).task.waitsFor, [{ id: first.id, title: null, status: null }]);
  const expected = tasks.update({ input: { id: second.id, dependencyIds: [] }, actor: 'user' });
  assert.equal(taskReadiness(expected).ready, true);
});

test('dependency schema opens an existing database twice and preserves task rows', (t) => {
  const { db, create, open } = fixture(t);
  const task = create('Existing');
  db.exec('DROP TABLE task_dependencies');
  initializeTasks({ db });
  assert.deepEqual(open().detail(task).task, task);
});

test('readiness filters before paging and only a person can start a waiting task', (t) => {
  const { tasks, create } = fixture(t);
  const first = create('First');
  const second = create('Second', [first.id]);
  assert.deepEqual(tasks.list({ readiness: 'waiting', limit: 1 }).map(({ id }) => id), [second.id]);
  assert.deepEqual(tasks.list({ readiness: 'ready', limit: 1 }).map(({ id }) => id), [first.id]);
  assert.throws(() => tasks.runner.start({ id: second.id, engine: 'fixture', actor: 'agent' }),
    (error: Error) => error.message.includes(first.id) && error.message.includes('unfinished'));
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
