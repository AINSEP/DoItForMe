import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sqliteKernel, withSyncSqliteTransaction } from '@jini-ai/db/kernel/sqlite';
import { migrate, sourceChecksum } from '@jini-ai/db/migrate';
import { sqliteClient } from '../sqlite-client.ts';
import { redactSecrets } from '@difm/contracts';
import { createSqliteReadQuery, type SqliteReadQuery, type SqliteReadableTable } from '@jini-ai/db/sql-query';
import type { SearchDatabase } from './database-search-projection.ts';

type Paths = Record<SearchDatabase, string>;
const readable = [
  { table: 'notification_content', columns: ['at', 'read_at', 'name', 'title', 'body'] },
  { table: 'installed_plugins', columns: ['id', 'name', 'enabled'] },
  { table: 'task_links', columns: ['task_id', 'source_url'] },
  { table: 'chat_usage', columns: ['conversation_id', 'at', 'input_tokens', 'output_tokens', 'cached_tokens', 'cost_usd'] },
] satisfies SqliteReadableTable[];

function sourceLink(value: unknown) {
  if (typeof value !== 'string' || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  // Query parameters and fragments can carry signed access even without a recognizable key name.
  return redactSecrets({ input: url.origin + url.pathname });
}

function numeric(value: unknown) {
  return typeof value === 'number' ? value : null;
}

function copyContent(source: DatabaseSync, target: DatabaseSync, tables: Set<string>) {
  const insert = target.prepare('INSERT INTO notification_content VALUES (?, ?, ?, ?, ?)');
  if (tables.has('notifications_events')) {
    const rows = source.prepare(`SELECT at, read_at, json_extract(event, '$.name') AS name,
      json_extract(event, '$.title') AS title, json_extract(event, '$.body') AS body FROM notifications_events
      WHERE id NOT LIKE 'approval:%' AND json_valid(event) AND json_type(event, '$.approval') IS NULL
        AND json_type(event, '$.approvalId') IS NULL AND json_type(event, '$.approval_id') IS NULL
        AND json_type(event, '$.title') = 'text' AND json_type(event, '$.body') = 'text'
        AND json_type(event, '$.name') = 'text'`);
    for (const row of rows.iterate()) insert.run(numeric(row.at), numeric(row.read_at), clean(row.name), clean(row.title), clean(row.body));
  }
  if (tables.has('plugin_installs')) {
    const plugin = target.prepare('INSERT INTO installed_plugins VALUES (?, ?, ?)');
    const rows = source.prepare(`SELECT id, enabled, json_extract(payload, '$.name') AS name FROM plugin_installs
      WHERE json_valid(payload) AND json_type(payload, '$.name') = 'text'`);
    for (const row of rows.iterate()) plugin.run(clean(row.id), clean(row.name), numeric(row.enabled));
  }
  if (tables.has('tasks')) copyLinks(source, target);
}

function copyLinks(source: DatabaseSync, target: DatabaseSync) {
  const task = target.prepare('INSERT INTO task_links VALUES (?, ?)');
  for (const row of source.prepare('SELECT id, source_url FROM tasks WHERE source_url IS NOT NULL').iterate()) {
    const link = sourceLink(row.source_url);
    if (link) task.run(clean(row.id), link);
  }
}

function clean(value: unknown) {
  return typeof value === 'string' ? redactSecrets({ input: value }) : null;
}

function copyUsage(source: DatabaseSync, target: DatabaseSync, tables: Set<string>) {
  if (!tables.has('desktop_chat_usage')) return;
  const session = tables.has('desktop_chat_usage_session_charges')
    ? '(SELECT SUM(cost_usd) FROM desktop_chat_usage_session_charges WHERE run_id = u.run_id)' : 'NULL';
  const insert = target.prepare('INSERT INTO chat_usage VALUES (?, ?, ?, ?, ?, ?)');
  const rows = source.prepare(`SELECT conversation_id, at, input_tokens, output_tokens, cached_tokens,
    direct_cost_usd, ${session} AS session FROM desktop_chat_usage u`);
  for (const row of rows.iterate()) {
    const cost = row.direct_cost_usd === null && row.session === null ? null : Number(row.direct_cost_usd) + Number(row.session);
    insert.run(clean(row.conversation_id), numeric(row.at), numeric(row.input_tokens), numeric(row.output_tokens), numeric(row.cached_tokens), cost);
  }
}

function projectSource(path: string, target: DatabaseSync, copy: typeof copyContent) {
  const source = new DatabaseSync(path, { readOnly: true });
  try {
    source.exec('PRAGMA trusted_schema=OFF');
    withSyncSqliteTransaction({ db: source, work: () => {
      const tables = source.prepare(`SELECT name FROM pragma_table_list AS t WHERE schema='main' AND type='table'
        AND NOT EXISTS (SELECT 1 FROM pragma_table_xinfo(t.name) WHERE hidden <> 0)`).all();
      copy(source, target, new Set(tables.map(({ name }) => String(name))));
    } }, { mode: 'deferred' });
  } finally { source.close(); }
}

async function populate(paths: Paths, file: string, signal?: AbortSignal) {
  const db = new DatabaseSync(file);
  try {
    const kernel = sqliteKernel({ source: sqliteClient({ db, file }) });
    await migrate({ kernel, ledgerTable: 'projection_schema', steps: [{
      id: '0001_details', checksum: sourceChecksum({ text: JSON.stringify(readable) }),
      up: async () => {
        for (const { table, columns } of readable) db.exec(`CREATE TABLE ${table} (${columns.join(', ')})`);
        signal?.throwIfAborted();
        projectSource(paths.app, db, copyContent);
        signal?.throwIfAborted();
        projectSource(paths.chats, db, copyUsage);
      },
    }] }, { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
  } finally { db.close(); }
}

// The SQL reader grants whole ordinary columns. Filter mixed fields before the
// caller's SELECT can see them, including in predicates and aggregate functions.
export function detailReader(paths: Paths): SqliteReadQuery {
  return {
    list: async () => readable,
    query: async (sql, signal) => {
      const directory = await mkdtemp(join(tmpdir(), 'difm-search-'));
      try {
        const filePath = join(directory, 'details.sqlite');
        await populate(paths, filePath, signal);
        return await createSqliteReadQuery({ filePath, readable }).query(sql, signal);
      } finally { await rm(directory, { recursive: true, force: true }); }
    },
  };
}
