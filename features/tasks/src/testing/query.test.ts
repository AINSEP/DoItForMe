import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Task } from '@difm/contracts';
import { filterTaskPage } from '../core/query.ts';

test('relative due dates use the supplied instant in the requested time zone', () => {
  const task = (date: string): Task => ({
    id: date, title: date, typeId: 'todo', status: 'new', fields: { 'due-date': date },
    sourceUrl: null, reason: null, evidence: null, createdAt: date, updatedAt: date,
  });
  const rows = [task('2026-12-22'), task('2026-12-23')];
  const now = () => Date.parse('2026-12-23T02:00:00Z');

  assert.deepEqual(filterTaskPage(rows, { due: 'today' }, { now, timeZone: 'America/Los_Angeles' }).rows, [rows[0]]);
  assert.deepEqual(filterTaskPage(rows, { due: 'today' }, { now, timeZone: 'UTC' }).rows, [rows[1]]);
});
