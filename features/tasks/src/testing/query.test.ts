import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Task } from '@difm/contracts';
import { filterTaskPage } from '../core/query.ts';

const dueTask = (date: string): Task => ({
    id: date, title: date, typeId: 'todo', status: 'new', fields: { 'due-date': date },
    sourceUrl: null, reason: null, evidence: null, createdAt: date, updatedAt: date,
  });

test('relative due dates use the supplied instant in the requested time zone', () => {
  const rows = [dueTask('2026-12-22'), dueTask('2026-12-23')];
  const now = () => Date.parse('2026-12-23T02:00:00Z');

  assert.deepEqual(filterTaskPage(rows, { due: 'today' }, { now, timeZone: 'America/Los_Angeles' }).rows, [rows[0]]);
  assert.deepEqual(filterTaskPage(rows, { due: 'today' }, { now, timeZone: 'UTC' }).rows, [rows[1]]);
});

test('due date filters include timestamps the task editor accepts', () => {
  const acrossMidnight = dueTask('2026-12-23T02:00:00Z');
  const wallTime = dueTask('2026-12-22T08:30');
  const oldText = dueTask('next check-in');
  const rows = [acrossMidnight, wallTime, oldText];
  const now = () => Date.parse('2026-12-23T02:00:00Z');

  assert.deepEqual(filterTaskPage(rows, { due: 'today' }, { now, timeZone: 'America/Los_Angeles' }).rows, [acrossMidnight, wallTime]);
  assert.deepEqual(filterTaskPage(rows, { due: 'today' }, { now, timeZone: 'UTC' }).rows, [acrossMidnight]);
  assert.deepEqual(filterTaskPage(rows, { due: 'none' }, { now }).rows, [oldText]);
  assert.deepEqual(filterTaskPage(rows, { sort: 'due-asc' }, { now, timeZone: 'UTC' }).rows, [wallTime, acrossMidnight, oldText]);
});

test('a search matches the title or the notes, ignoring case', () => {
  const task = (id: string, title: string, fields: Task['fields']): Task => ({
    id, title, fields, typeId: 'to-do', status: 'new', sourceUrl: null, reason: null, evidence: null,
    createdAt: '2026-12-23', updatedAt: '2026-12-23',
  });
  const rows = [task('a', 'Call the Plumber', {}), task('b', 'Errands', { notes: 'Ask the plumber for a quote' }),
    task('c', 'Plumb', { owner: 'plumber' })];
  const found = (query: string) => filterTaskPage(rows, { query }, { now: Date.now }).rows.map(({ id }) => id);

  assert.deepEqual(found('PLUMBER'), ['a', 'b']);
  assert.deepEqual(found('quote'), ['b']);
  // A match never spans the title and the notes.
  assert.deepEqual(found('errandsask'), []);
});
