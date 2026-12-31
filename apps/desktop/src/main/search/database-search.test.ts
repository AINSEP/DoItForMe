import { contentReader } from '@difm/chat/adapters';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import type { CommandCaller } from '@difm/contracts';
import { databaseSearch } from './database-search.ts';
import { readableDatabase, type SearchDatabase } from './database-search-projection.ts';

// Keep these expectations independent of the runtime allowlist. Each table is
// created in the fixture so a refusal cannot be explained by a missing table.
const protectedTables = {
  app: {
    action_mode_audit: 'operation', action_mode_permissions: 'target', command_advisories: 'findings',
    command_operations: 'approval_decision', computer_use_audit: 'thumbnail', desktop_api_key_checks: 'status',
    fast_api_keys: 'secret_id', learning_review_days: 'count', mcp_grants: 'fingerprint', mcp_oauth_vault: 'envelope',
    mcp_secret_refs: 'secret_id', mcp_tool_catalogs: 'tools_json', messaging_cursors: 'cursor', messaging_inbound_claims: 'key',
    messaging_pairings: 'chat_id', messaging_replies: 'approval_id', messaging_send_receipts: 'state',
    notifications_desktop_events: 'name', notifications_fenced_outbox: 'claim_token', page_effect_receipts: 'payload',
    pdf_signing_appearance: 'appearance', pdf_signing_audit: 'fields', plugin_control_approvals: 'target',
    plugin_control_connections: 'secret_id', plugin_control_grants: 'target', plugin_page_grants: 'permission',
    plugin_secret_refs: 'secret_id', route_slug_changes: 'title', secret_card_outcomes: 'status',
    secrets_vault: 'sealed_key_id sealed_ciphertext sealed_nonce sealed_alg last4 token_length meta',
    simulated_effect_deliveries: 'receipt', skill_learning_runs: 'status', skill_uses: 'run_id',
    task_action_receipts: 'outcome', task_approvals: 'action hash hold state', tool_attempts: 'login_site login_username approval',
    trash_audit: 'deleted_by', website_login_approvals: 'origin', website_login_usage: 'login_id',
  },
  chats: {
    assistant_agent_sessions: 'session_id', desktop_chat_approval_outcomes: 'resource', desktop_chat_runs: 'sessionKey',
    desktop_chat_usage: 'input_tokens', desktop_chat_usage_session_charges: 'session_key', desktop_tool_gaps: 'payload',
    jini_event_log_entries: 'data', jini_event_log_runs: 'next_cursor', phone_reviews: 'args',
    phone_run_events: 'detail', phone_threads: 'pairingId', route_slug_changes: 'title', trash_audit: 'deleted_by',
  },
} as const;

const mixedColumns = {
  app: {
    chat_agent_plugin_state: 'state', desktop_library_documents: 'bytes', editable_views: 'install_intent', learning_events: 'review_id',
    mcp_servers: 'config', message_drafts: 'pairing_id', notifications_events: 'id event', pdf_signing_drafts: 'data',
    plugin_installs: 'payload', task_goal_attempts: 'claimed_by', task_goal_checks: 'evidence_json',
    task_incoming_events: 'duplicate_key body_hash', tasks: 'source_url', trash_items: 'snapshot',
  },
  chats: {
    ai_chat_messages: 'events_json', ai_chats: 'scope_id owner_kind owner_id', phone_runs: 'pairingId', trash_items: 'snapshot',
  },
} as const;

type ListedTable = { table: string; columns: string[] };

const contentSchema = {
  app: `
    CREATE TABLE tasks (id TEXT, status TEXT, created_at TEXT, updated_at TEXT, title TEXT, fields TEXT,
      source_url TEXT, reason TEXT, evidence TEXT, browser_access TEXT, type_id TEXT, future_private TEXT);
    CREATE TABLE task_dependencies (task_id TEXT, dependency_id TEXT);
    CREATE TABLE task_types (id TEXT, plugin_id TEXT, definition TEXT);
    CREATE TABLE task_steps (task_id TEXT, key TEXT, state TEXT, attempt INTEGER, notes TEXT);
    CREATE TABLE task_events (id TEXT, task_id TEXT, at TEXT, actor TEXT, message TEXT, evidence TEXT);
    CREATE TABLE saved_answers (scope TEXT, key TEXT, answer TEXT);
    CREATE TABLE task_artifacts (id TEXT, task_id TEXT, kind TEXT, state TEXT, content TEXT, file_ref TEXT, created_at TEXT);
    CREATE TABLE notes (id TEXT, title TEXT, body TEXT, tags TEXT, revision INTEGER, updated_at TEXT, sticky TEXT);
    CREATE TABLE future_private_table (id TEXT);
    CREATE VIEW task_sources AS SELECT source_url FROM tasks;
    CREATE VIEW task_states AS SELECT status FROM tasks;

    INSERT INTO tasks (id, title, status, fields, source_url, future_private)
      VALUES ('task-1', 'Review invoice', 'new', '{"client":"Sample"}', 'https://example.invalid', 'fixture');
    INSERT INTO tasks (id, title, status) VALUES ('task-2', 'File receipts', 'done');
    INSERT INTO task_dependencies VALUES ('task-1', 'task-2');
    INSERT INTO notes (id, title, body) VALUES ('note-1', 'Release notes', 'Example note body');
  `,
  chats: `
    CREATE TABLE ai_chats (id TEXT, title TEXT, scope_id TEXT, owner_kind TEXT, owner_id TEXT);
    CREATE TABLE ai_chat_messages (id TEXT, conversation_id TEXT, role TEXT, content TEXT, events_json TEXT);
    INSERT INTO ai_chats (id, title) VALUES ('chat-1', 'Release planning');
    INSERT INTO ai_chat_messages VALUES ('message-1', 'chat-1', 'user', 'Collect the milestones', 'fixture');
  `,
} as const;

function createFixture(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'difm-sql-read-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const paths = { app: join(directory, 'app.sqlite'), chats: join(directory, 'chats.sqlite') };
  for (const source of ['app', 'chats'] as const) seed(paths[source], source);
  return commands(paths);
}

function seed(file: string, source: SearchDatabase) {
  const db = new DatabaseSync(file);
  try {
    db.exec(contentSchema[source]);
    for (const [table, columns] of Object.entries(protectedTables[source])) seedProtectedTable(db, table, columns.split(' '));
    const existing = new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map(({ name }) => name));
    for (const [table, columns] of Object.entries(mixedColumns[source])) {
      // The first column matches a declared grant for tables outside the hand-seeded content fixture.
      if (!existing.has(table)) {
        const point = readableDatabase[source].find((grant) => grant.table === table)?.columns[0] ?? 'id';
        seedProtectedTable(db, table, [point, ...columns.split(' ')]);
      }
    }
  } finally {
    db.close();
  }
}

function seedProtectedTable(db: DatabaseSync, table: string, columns: readonly string[]) {
  db.exec(`CREATE TABLE "${table}" (${columns.map((column) => `"${column}" TEXT`).join(', ')})`);
  db.prepare(`INSERT INTO "${table}" VALUES (${columns.map(() => '?').join(', ')})`).run(...columns.map(() => 'fixture'));
}

function commands(paths: Record<SearchDatabase, string>) {
  const registry = new CommandRegistry<CommandCaller>({
    now: Date.now, newId: randomUUID, log: () => {}, approve: async () => assert.fail('Unexpected approval'),
  });
  for (const command of databaseSearch(paths, contentReader)) registry.register(command);
  const signal = new AbortController().signal;
  const caller: CommandCaller = {
    actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'run', signal,
    tool: { context: {
      executionId: 'call', principal: { id: 'desktop-operator', roles: ['owner'] }, run: { id: 'run' }, input: {}, signal,
    } },
  };
  return {
    list: (database?: SearchDatabase | 'content') => registry.invoke('sqlite_list_readable', database ? { database } : {}, caller),
    query: (sql: string, database?: SearchDatabase | 'content') => registry.invoke('sqlite_read_query', { sql, ...(database && { database }) }, caller),
  };
}

test('SQL searches task titles and fields, joins dependencies and searches notes and chats', async (t) => {
  const { list, query } = createFixture(t);
  const taskColumns = ['id', 'status', 'created_at', 'updated_at', 'title', 'fields', 'reason', 'evidence', 'browser_access', 'type_id'];
  assert.deepEqual(await list(), await list('app'));
  assert.deepEqual((await list('app') as ListedTable[]).find(({ table }) => table === 'tasks'),
    { table: 'tasks', columns: taskColumns });
  assert.deepEqual(await query("SELECT title, fields FROM tasks WHERE title LIKE '%invoice%'"),
    { columns: ['title', 'fields'], rows: [['Review invoice', '{"client":"Sample"}']], truncated: null });
  assert.deepEqual(await query(`
    SELECT task.id, prerequisite.status
    FROM tasks AS task
    JOIN task_dependencies AS link ON link.task_id = task.id
    JOIN tasks AS prerequisite ON prerequisite.id = link.dependency_id
  `), { columns: ['id', 'status'], rows: [['task-1', 'done']], truncated: null });
  assert.deepEqual(await query("SELECT body FROM notes WHERE title = 'Release notes'"),
    { columns: ['body'], rows: [['Example note body']], truncated: null });
  assert.deepEqual(await list('chats').then((value) =>
    (value as ListedTable[]).find(({ table }) => table === 'ai_chat_messages')),
  { table: 'ai_chat_messages', columns: ['id', 'conversation_id', 'role', 'content'] });
  assert.deepEqual(await query('SELECT title, content FROM ai_chats JOIN ai_chat_messages ON ai_chats.id = conversation_id', 'chats'),
    { columns: ['title', 'content'], rows: [['Release planning', 'Collect the milestones']], truncated: null });
  await assert.rejects(query('SELECT content FROM ai_chat_messages'), /SQL refused/u);
  await assert.rejects(query('SELECT title FROM tasks', 'chats'), /SQL refused/u);
});

for (const source of ['app', 'chats'] as const) {
  test(`SQL refuses protected tables and columns in ${source}`, async (t) => {
    const { list, query } = createFixture(t);
    const listed = new Map((await list(source) as ListedTable[]).map(({ table, columns }) => [table, columns]));
    const grants = new Map<string, readonly string[]>(readableDatabase[source].map(({ table, columns }) => [table, columns]));
    for (const [table, columns] of Object.entries(protectedTables[source])) {
      await t.test(table, async () => {
        assert.equal(grants.has(table), false);
        assert.equal(listed.has(table), false);
        await assert.rejects(query(`SELECT count(*) FROM "${table}"`, source), /SQL refused/u);
        for (const column of columns.split(' ')) {
          await assert.rejects(query(`SELECT "${column}" FROM "${table}"`, source), /SQL refused/u);
        }
      });
    }
    for (const [table, columns] of Object.entries(mixedColumns[source])) {
      for (const column of columns.split(' ')) {
        await t.test(`${table}.${column}`, async () => {
          assert.equal(grants.get(table)?.includes(column), false);
          assert.equal(listed.get(table)?.includes(column), false);
          await assert.rejects(query(`SELECT "${column}" FROM "${table}"`, source), /SQL refused/u);
        });
      }
    }
  });
}

const deniedSql = [
  'SELECT * FROM tasks',
  'SELECT future_private FROM tasks',
  'SELECT id FROM future_private_table',
  'SELECT t.id, v.envelope FROM tasks AS t CROSS JOIN mcp_oauth_vault AS v',
  'SELECT t.id FROM tasks AS t JOIN tasks AS other ON other.source_url = t.id',
  'SELECT id FROM tasks WHERE EXISTS (SELECT 1 FROM mcp_oauth_vault WHERE envelope IS NOT NULL)',
  'SELECT (SELECT source_url FROM tasks LIMIT 1)',
  'SELECT source_url FROM task_sources',
  'SELECT status FROM task_states',
  'PRAGMA table_info(mcp_oauth_vault)',
  "ATTACH DATABASE ':memory:' AS other",
  "SELECT name FROM pragma_table_info('mcp_oauth_vault')",
  'SELECT sql FROM sqlite_schema',
  'SELECT sql FROM main.sqlite_master',
  'SELECT sql FROM sqlite_temp_schema',
  "UPDATE tasks SET status = 'done'",
];

test('SQLite keeps new schema and indirect reads outside the projection', async (t) => {
  const { query } = createFixture(t);
  for (const sql of deniedSql) await t.test(sql, () => assert.rejects(query(sql), /SQL refused/u));
});

test('content SQL exposes reviewed fields without raw approval, routing, session or credential data', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'difm-content-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const paths = { app: join(directory, 'app.sqlite'), chats: join(directory, 'chats.sqlite') };
  const app = new DatabaseSync(paths.app);
  app.exec(`
    CREATE TABLE notifications_events(id, at, read_at, event);
    INSERT INTO notifications_events VALUES
      ('notice', 1, NULL, '{"title":"Done","body":"Ready","messagingPairingId":"private"}'),
      ('other', 2, NULL, '{"title":"Hidden","body":"Review","approval":{"id":"private"}}');
    CREATE TABLE tasks(id, source_url);
    INSERT INTO tasks VALUES ('one','https://user:private@example.org/item?signature=private#private'), ('two','data:text/plain,private');
    CREATE TABLE plugin_installs(id, payload, enabled);
    INSERT INTO plugin_installs VALUES ('plugin','{"name":"Calendar","setup":"private"}',1);
    CREATE TABLE messaging_send_receipts(pairing_id,message_id,state,updated_at);
    INSERT INTO messaging_send_receipts VALUES ('private','one','sent',3);
    CREATE TABLE messaging_inbound_claims(key,received_at);
    INSERT INTO messaging_inbound_claims VALUES ('private',4);
    CREATE TABLE secrets_vault(sealed_key_id);
    INSERT INTO secrets_vault VALUES ('private');
  `);
  app.close();
  const chats = new DatabaseSync(paths.chats);
  chats.exec(`
    CREATE TABLE phone_runs(thread,title,at,pairingId);
    INSERT INTO phone_runs VALUES ('thread','Shopping',1,'private');
    CREATE TABLE desktop_chat_usage(run_id,conversation_id,at,engine,model,input_tokens,output_tokens,cached_tokens,direct_cost_usd);
    INSERT INTO desktop_chat_usage VALUES ('run','chat',5,'fake','fixture',10,20,3,0.25);
    CREATE TABLE desktop_chat_usage_session_charges(session_key,run_id,at,cost_usd,charged_usd);
    INSERT INTO desktop_chat_usage_session_charges VALUES ('private','run',5,0.25,0.2);
  `);
  chats.close();
  const { query } = commands(paths);
  assert.deepEqual(await query(`SELECT title, body, source_url, installed_plugins.name, state, received_at
    FROM notifications, task_sources, installed_plugins, sent_messages, received_messages`, 'content'), {
    columns: ['title', 'body', 'source_url', 'name', 'state', 'received_at'],
    rows: [['Done', 'Ready', 'https://example.org/item', 'Calendar', 'sent', 4]], truncated: null,
  });
  assert.deepEqual(await query(`SELECT title, input_tokens, output_tokens, cached_tokens, direct_cost_usd, charged_usd
    FROM phone_threads, chat_usage JOIN chat_charges USING (run_id)`, 'content'), {
    columns: ['title', 'input_tokens', 'output_tokens', 'cached_tokens', 'direct_cost_usd', 'charged_usd'],
    rows: [['Shopping', 10, 20, 3, 0.25, 0.2]], truncated: null,
  });
  for (const fields of ['sealed_key_id FROM secrets_vault', 'session_key FROM chat_charges', 'payload FROM installed_plugins',
    'pairing_id FROM sent_messages', 'key FROM received_messages', 'event FROM notifications', 'pairingId FROM phone_threads']) {
    await assert.rejects(query('SELECT ' + fields, 'content'), /SQL refused/u);
  }
});
