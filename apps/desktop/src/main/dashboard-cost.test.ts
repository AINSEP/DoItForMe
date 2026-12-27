import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bindDashboardSummary, type DashboardPorts } from '@difm/admin';

test('the dashboard builds rows only for the overdue tasks it shows', async () => {
  let built = 0;
  const overdue = Array.from({ length: 300 }, (_, n) => ({ id: 't' + n, title: 'Task ' + n, fields: { 'due-date': '2000-01-01' },
    get status() { built++; return 'new' as const; } }));
  const none = { count: 0, items: [] };
  const ports = { records: { phone: () => none, runs: () => none, signing: () => none }, tasks: () => [],
    openTodos: () => overdue, calendar: async () => ({ entries: [], sync: 'idle' }),
    notifications: () => none, approvals: () => none } as unknown as DashboardPorts;
  const summary = await bindDashboardSummary(ports, () => Date.UTC(2026, 11, 23, 12))({ limit: 5 }, { actor: 'user', origin: 'renderer', scope: 'desktop', turn: 'turn-1', timeZone: 'UTC' });
  assert.equal(summary.todos.overdue.count, 300);
  assert.equal(summary.todos.overdue.items.length, 5);
  assert.equal(built, 5);
});
