import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localEntries } from '../core/sources.mts';

test('all-day task filtering formats the local range once for thousands of tasks', (t) => {
  const format = Intl.DateTimeFormat;
  const calls = t.mock.method(Intl, 'DateTimeFormat', function (...args: ConstructorParameters<typeof Intl.DateTimeFormat>) {
    return new format(...args);
  });
  const tasks = Array.from({ length: 3_000 }, (_, id) => ({
    id: String(id), title: 'Task', fields: { 'due-date': id % 2 ? '2026-03-07' : '2026-03-08' },
  }));
  const entries = localEntries({ tasks: () => tasks, schedules: () => [], recurrence: () => () => undefined,
    report: () => assert.fail('Unexpected calendar incident') },
  { start: '2026-03-08T04:00:00Z', end: '2026-03-09T04:00:00Z', timeZone: 'America/New_York' });
  assert.equal(entries.length, 3_000);
  assert.equal(calls.mock.callCount(), 1);
});
