import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);

test('read task metadata through the assistant command surface', ['sqlite_list_readable', 'sqlite_read_query'], async () => {
  const fixture = await createFixture();
  try {
    await fixture.turn(async ({ call }) => {
      const read = (toolId, input) => call('execute_readonly_delegated_tool', { toolId, input });
      const { id, status } = await call('execute_delegated_tool', { toolId: 'task.create', input: { title: 'Example task' } });
      const projection = await read('sqlite_list_readable', {});
      assert.deepEqual(projection.map(({ table }) => table).sort(), ['task_dependencies', 'tasks']);
      assert.deepEqual(projection.find(({ table }) => table === 'tasks')?.columns, ['id', 'status', 'created_at', 'updated_at']);
      assert.deepEqual(await read('sqlite_read_query', { sql: 'SELECT id, status FROM tasks' }),
        { columns: ['id', 'status'], rows: [[id, status]], truncated: null });
      await assert.rejects(read('sqlite_read_query', { sql: 'SELECT fields FROM tasks' }), /SQL refused/u);
    });
  } finally {
    await fixture.close();
  }
});
