import assert from 'node:assert/strict';
import { test } from 'node:test';
import { taskRecord, type Task } from '@difm/contracts';
import { filterTaskPage } from '@difm/tasks';

const task = ({ title, notes, status }: { title: string; notes?: string; status?: Task['status'] }) => taskRecord.parse({
  id: '00000000-0000-4000-8000-000000000001', typeId: 'to-do', title, status: status ?? 'new',
  fields: notes ? { notes } : {}, sourceUrl: null, reason: null, evidence: null,
  createdAt: '2026-12-15T00:00:00.000Z', updatedAt: '2026-12-15T00:00:00.000Z',
});

test('task text search matches the title or notes and keeps the total before paging', () => {
  const rows = [task({ title: 'Buy stamps' }), task({ title: 'Groceries', notes: 'Also buy stamps' }), task({ title: 'Call dentist' })];
  const found = filterTaskPage(rows, { query: 'STAMPS' }, { now: Date.now });
  assert.equal(found.total, 2);
  assert.deepEqual(found.rows.map(({ title }) => title), ['Buy stamps', 'Groceries']);
  const page = filterTaskPage(rows, { query: 'stamps', limit: 1, offset: 1 }, { now: Date.now });
  assert.equal(page.total, 2);
  assert.deepEqual(page.rows.map(({ title }) => title), ['Groceries']);
});

test('task text search still combines with status and due filters', () => {
  const rows = [task({ title: 'Buy stamps', status: 'done' }), task({ title: 'Buy envelopes' })];
  const found = filterTaskPage(rows, { query: 'buy', status: 'open' }, { now: Date.now });
  assert.equal(found.total, 1);
  assert.deepEqual(found.rows.map(({ title }) => title), ['Buy envelopes']);
});
