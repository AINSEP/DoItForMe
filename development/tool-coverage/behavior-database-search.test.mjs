import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);

test('search task titles and chat history through the assistant SQL commands', ['sqlite_list_readable', 'sqlite_read_query'], async () => {
  const fixture = await createFixture();
  try {
    const threadId = await fixture.page.evaluate(async () => {
      const { id } = await window.difm.chat.history.create();
      await window.difm.chat.history.rename({ id, title: 'SQL release chat' });
      return id;
    });
    await fixture.turn(async ({ call }) => {
      const read = (toolId, input) => call('execute_readonly_delegated_tool', { toolId, input });
      const { id, status } = await call('execute_delegated_tool', {
        toolId: 'task.create', input: { title: 'Example invoice task', fields: { notes: 'Sample details' } },
      });
      const projection = await read('sqlite_list_readable', {});
      for (const table of ['tasks', 'task_dependencies', 'notes', 'office_items', 'memory_entries', 'agent_plugin_calendar_events', 'scheduler_schedules']) {
        assert.ok(projection.some((entry) => entry.table === table), table);
      }
      assert.ok(projection.find(({ table }) => table === 'tasks')?.columns.includes('title'));
      assert.deepEqual(await read('sqlite_read_query', { sql: "SELECT id, status FROM tasks WHERE title LIKE '%invoice%'" }),
        { columns: ['id', 'status'], rows: [[id, status]], truncated: null });
      assert.deepEqual(await read('sqlite_read_query', { sql: 'SELECT fields FROM tasks' }),
        { columns: ['fields'], rows: [['{"notes":"Sample details"}']], truncated: null });
      assert.ok((await read('sqlite_list_readable', { database: 'chats' })).some(({ table }) => table === 'ai_chat_messages'));
      const chat = await read('sqlite_read_query', { database: 'chats', sql: `
        SELECT ai_chats.id, title FROM ai_chats
        JOIN ai_chat_messages ON ai_chats.id = conversation_id
        WHERE title = 'SQL release chat' AND role = 'user' AND content LIKE '%Milestone record search%'
      ` });
      assert.deepEqual(chat, { columns: ['id', 'title'], rows: [[threadId, 'SQL release chat']], truncated: null });
      await assert.rejects(read('sqlite_read_query', { sql: 'SELECT source_url FROM tasks' }), /SQL refused/u);
      await assert.rejects(read('sqlite_read_query', { database: 'chats', sql: 'SELECT events_json FROM ai_chat_messages' }), /SQL refused/u);
    }, {}, 'Milestone record search', threadId);
  } finally {
    await fixture.close();
  }
});
