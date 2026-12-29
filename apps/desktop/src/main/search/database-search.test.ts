import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import type { CommandCaller } from '@difm/contracts';
import { databaseSearch, readableTaskMetadata } from './database-search.ts';

function seed(file: string) {
  const db = new DatabaseSync(file);
  try {
    db.exec(`
      CREATE TABLE tasks (id TEXT, status TEXT, created_at TEXT, updated_at TEXT,
        title TEXT, fields TEXT, source_url TEXT, reason TEXT, evidence TEXT, browser_access TEXT, type_id TEXT,
        future_private TEXT);
      CREATE TABLE task_dependencies (task_id TEXT, dependency_id TEXT);
      CREATE TABLE mcp_oauth_vault (binding TEXT, envelope TEXT, revision INTEGER);
      CREATE TABLE task_approvals (task_id TEXT);
      CREATE TABLE future_private_table (id TEXT);
      CREATE VIEW task_fields AS SELECT fields FROM tasks;
      CREATE VIEW task_states AS SELECT status FROM tasks;

      INSERT INTO tasks (id, status, fields, future_private) VALUES ('task-1', 'new', '{"value":"fixture"}', 'fixture');
      INSERT INTO tasks (id, status) VALUES ('task-2', 'done');
      INSERT INTO task_dependencies VALUES ('task-1', 'task-2');
      INSERT INTO mcp_oauth_vault VALUES ('fixture', 'fixture', 1);
      INSERT INTO task_approvals VALUES ('task-1');
      INSERT INTO future_private_table VALUES ('fixture');
    `);
  } finally {
    db.close();
  }
}

function commands(file: string) {
  const registry = new CommandRegistry<CommandCaller>({
    now: Date.now, newId: randomUUID, log: () => {}, approve: async () => assert.fail('Unexpected approval'),
  });
  for (const command of databaseSearch(file)) registry.register(command);
  const signal = new AbortController().signal;
  const caller: CommandCaller = {
    actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'run', signal,
    tool: { context: {
      executionId: 'call', principal: { id: 'desktop-operator', roles: ['owner'] }, run: { id: 'run' }, input: {}, signal,
    } },
  };
  return {
    list: () => registry.invoke('sqlite_list_readable', {}, caller),
    query: (sql: string) => registry.invoke('sqlite_read_query', { sql }, caller),
  };
}

const allowed = [
  { table: 'tasks', columns: ['id', 'status', 'created_at', 'updated_at'] },
  { table: 'task_dependencies', columns: ['task_id', 'dependency_id'] },
];

const excluded = [
  'SELECT * FROM tasks',
  ...['title', 'fields', 'source_url', 'reason', 'evidence', 'browser_access', 'type_id', 'future_private']
    .map((column) => `SELECT ${column} FROM tasks`),
  'SELECT envelope FROM mcp_oauth_vault',
  'SELECT task_id FROM task_approvals',
  'SELECT id FROM future_private_table',
  'SELECT t.id, v.envelope FROM tasks AS t CROSS JOIN mcp_oauth_vault AS v',
  'SELECT t.id FROM tasks AS t JOIN tasks AS other ON other.fields = t.id',
  'SELECT id FROM tasks WHERE EXISTS (SELECT 1 FROM mcp_oauth_vault WHERE envelope IS NOT NULL)',
  'SELECT (SELECT fields FROM tasks LIMIT 1)',
  'SELECT fields FROM task_fields',
  'SELECT status FROM task_states',
  'PRAGMA table_info(mcp_oauth_vault)',
  "SELECT name FROM pragma_table_info('mcp_oauth_vault')",
  'SELECT sql FROM sqlite_schema',
  'SELECT sql FROM main.sqlite_master',
  'SELECT sql FROM sqlite_temp_schema',
  "UPDATE tasks SET status = 'done'",
];

test('assistant SQL reads enforce the explicit table and column projection', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'difm-sql-read-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'fixture.sqlite');
  seed(file);
  const { list, query } = commands(file);

  // Review every grant change even if a newly granted table is absent from this fixture.
  assert.deepEqual(readableTaskMetadata, allowed);
  assert.deepEqual(await list(), allowed);
  assert.deepEqual(await query(`
    SELECT task.id, prerequisite.status
    FROM tasks AS task
    JOIN task_dependencies AS link ON link.task_id = task.id
    JOIN tasks AS prerequisite ON prerequisite.id = link.dependency_id
  `), { columns: ['id', 'status'], rows: [['task-1', 'done']], truncated: null });

  for (const sql of excluded) {
    await t.test(sql, () => assert.rejects(query(sql), /SQL refused/u));
  }
});
