import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { CommandInfo, Risk } from '@difm/commands';
import { migrateAppStorage } from './app-storage-migrations.ts';
import { bindChatActivity } from './composition/bridges/chat-activity.ts';
import { createToolActivity } from './composition/bridges/admin-storage.ts';

const caller = { runId: 'run', principalId: 'operator' };
const info = (id: string, risk: Risk) => ({ id, risk }) as CommandInfo;
const risks: Record<string, Risk> = { 'navigation.open': 'local-reversible', 'navigation.selectSection': 'local-reversible',
  'calendar.tab': 'local-reversible', 'files.view': 'local-reversible', 'examples.show': 'local-reversible' };

test('commands that only move the view are recorded as reads and stay out of the changes list', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  await migrateAppStorage({ db, file: ':memory:' });
  const activity = createToolActivity(db);
  const { audit } = bindChatActivity({ activity, reporter: { record: () => assert.fail('Unexpected report') } as never,
    registry: { describe: (id) => info(id, risks[id]!) } })({ eventLog: {} as never, observeStartup: () => {}, forgetStartup: () => {}, observePhone: () => {} });
  for (const toolId of Object.keys(risks)) {
    await audit.dispatch({ caller, handle: async () => Response.json({ result: { output: null } }),
      request: new Request('http://localhost/api/delegated-tool-calls', { method: 'POST',
        body: JSON.stringify({ toolId: 'difm_command_dispatch', input: { toolId, input: {} } }) }) });
  }
  const recorded = (await activity.list({ view: 'attempts' })).rows;
  assert.deepEqual(Object.fromEntries(recorded.map((row) => [row.tool, row.risk])), { 'navigation.open': 'read',
    'navigation.selectSection': 'read', 'calendar.tab': 'read', 'files.view': 'write', 'examples.show': 'write' });
  const changes = (await activity.list({ view: 'attempts' }, { changesOnly: true })).rows;
  assert.deepEqual(changes.map((row) => row.tool).sort(), ['examples.show', 'files.view']);
});
