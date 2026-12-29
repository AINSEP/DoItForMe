import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { CommandInfo, Risk } from '@difm/commands';
import { createDesktopCommands } from './commands/service.ts';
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

test('startup caps eligible tool attempts and preserves all command operations', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  await migrateAppStorage({ db, file: ':memory:' });
  const now = Date.now();
  const rows = `WITH RECURSIVE n(i) AS (
    VALUES (1) UNION ALL SELECT i + 1 FROM n WHERE i < 10004
  ), seed AS (
    SELECT i, CASE i WHEN 1 THEN NULL WHEN 2 THEN 0 ELSE ? END AS retained_from FROM n
  )`;
  db.prepare(`${rows} INSERT INTO command_operations
    (id, command, actor, scope, turn, risk, at, state, approval_decision, retained_from)
    SELECT i, 'sample.read', 'user', 'test', 'turn', 'read', 0, 'applied',
      CASE i WHEN 3 THEN 'approved' END, retained_from FROM seed`).run(now);
  db.prepare(`${rows} INSERT INTO tool_attempts
    (id, at, run_id, principal, agent, tool, source, risk, approval, outcome, digest, retained_from)
    SELECT i, 'old', 'run', 'operator', 'test', 'sample.read', 'native', 'read',
      CASE i WHEN 3 THEN 'approved' ELSE 'not-required' END, 'completed', 'digest', retained_from FROM seed`).run(now);
  const commandRows = db.prepare('SELECT * FROM command_operations ORDER BY CAST(id AS INTEGER)');
  const commandsBeforeStartup = commandRows.all();
  createDesktopCommands({ db, changed: () => {} }).close();
  createToolActivity(db);
  assert.equal(commandsBeforeStartup.length, 10_004);
  assert.deepEqual(commandRows.all(), commandsBeforeStartup);
  const ids = db.prepare('SELECT id FROM tool_attempts ORDER BY CAST(id AS INTEGER)').all().map(({ id }) => id);
  assert.equal(ids.length, 10_002);
  assert.deepEqual(ids.slice(0, 3), ['1', '3', '5']);
  assert.equal(ids.at(-1), '10004');
});
