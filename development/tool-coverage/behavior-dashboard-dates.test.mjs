import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);

test('Dashboard and task search agree on timed deadlines across midnight', ['dashboard.get', 'task.list'], async () => {
  const timeZone = 'America/Los_Angeles';
  const fixture = await createFixture();
  try {
    await fixture.turn(async ({ call }) => {
      const get = (toolId, input = {}) => call('execute_delegated_tool', { toolId, input });
      const { date } = await get('dashboard.get');
      const create = (title, due) => fixture.page.evaluate(({ title, due }) =>
        window.difm.tasks.create({ title, fields: { 'due-date': due } }), { title, due });
      const today = await create('Pack samples', date + 'T09:00:00');
      const earlier = await create('Order samples', date + 'T01:00:00Z');
      const summary = await get('dashboard.get');
      assert.equal(summary.timeZone, timeZone);
      for (const [task, due, section] of [[today, 'today', 'dueToday'], [earlier, 'overdue', 'overdue']]) {
        const list = await get('task.list', { due, timeZone, query: task.title });
        assert.deepEqual(list.rows.map(({ id }) => id), [task.id]);
        const row = summary.todos[section].items.find(({ id }) => id === task.id);
        assert.equal(row?.title, task.title);
        assert.equal(row.date, section === 'dueToday' ? date : new Date(date + 'T01:00:00Z').toLocaleDateString('sv-SE', { timeZone }));
      }
    }, { workspace: { page: 'dashboard', timeZone } });
  } finally { await fixture.close(); }
});
