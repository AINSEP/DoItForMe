import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openNodeSqliteClient, sqliteKernel, type NodeSqliteClient } from '@jini-ai/db/kernel/sqlite';
import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';
import { createSqliteReadQuery, type SqliteReadQuery } from '@jini-ai/db/sql-query';

// The source columns mix personal records with private routing and approval data.
// Only these fixed projections cross into the file visible to assistant SQL.
const app = [
  ['notifications_events', 'notifications', 'at, read_at, name, title, body, severity',
    `SELECT at, read_at, event ->> '$.name', event ->> '$.title', event ->> '$.body', event ->> '$.severity'
     FROM notifications_events WHERE CASE WHEN json_valid(event) THEN
       json_type(event, '$.approval') IS NULL AND json_type(event, '$.approvalId') IS NULL
       AND json_type(event, '$.approval_id') IS NULL AND id NOT LIKE 'approval:%' AND id NOT LIKE '%-review:%'
       AND json_type(event, '$.title') = 'text' AND json_type(event, '$.body') = 'text' END`],
  ['plugin_installs', 'installed_plugins', 'id, name, enabled',
    `SELECT id, payload ->> '$.name', enabled FROM plugin_installs
     WHERE CASE WHEN json_valid(payload) THEN json_type(payload, '$.name') = 'text' END`],
  ['tasks', 'task_sources', 'task_id, source_url',
    'SELECT id, public_link(source_url) FROM tasks WHERE public_link(source_url) IS NOT NULL'],
  ['messaging_send_receipts', 'sent_messages', 'message_id, state, updated_at',
    'SELECT message_id, state, updated_at FROM messaging_send_receipts'],
  ['messaging_inbound_claims', 'received_messages', 'received_at',
    'SELECT received_at FROM messaging_inbound_claims'],
] as const;

const chats = [
  ['desktop_chat_usage', 'chat_usage', 'run_id, conversation_id, at, engine, model, input_tokens, output_tokens, cached_tokens, direct_cost_usd',
    'SELECT run_id, conversation_id, at, engine, model, input_tokens, output_tokens, cached_tokens, direct_cost_usd FROM desktop_chat_usage'],
  ['desktop_chat_usage_session_charges', 'chat_charges', 'run_id, at, cost_usd, charged_usd',
    'SELECT run_id, at, cost_usd, charged_usd FROM desktop_chat_usage_session_charges'],
  ['phone_runs', 'phone_threads', 'thread, title, at',
    'SELECT thread, title, max(at) FROM phone_runs GROUP BY thread'],
] as const;

const readable = [...app, ...chats].map(([, table, names]) => ({ table, columns: names.split(', ') }));

function publicLink(value: unknown) {
  if (typeof value !== 'string') return null;
  const url = URL.parse(value);
  // Userinfo, signed parameters and fragments are never part of the search key.
  return url && ['https:', 'http:'].includes(url.protocol) ? url.origin + url.pathname : null;
}

function project(source: DatabaseSync, output: NodeSqliteClient, entries: typeof app | typeof chats, signal?: AbortSignal) {
  const tables = new Set(source.prepare('PRAGMA main.table_list').all()
    .filter(({ schema, type }) => schema === 'main' && type === 'table').map(({ name }) => name));
  source.function('public_link', publicLink);
  for (const [from, table, columns, sql] of entries) {
    if (!tables.has(from)) continue;
    const insert = output.prepare(`INSERT INTO ${table} VALUES (${columns.split(', ').map(() => '?').join(', ')})`);
    const rows = source.prepare(sql);
    rows.setReturnArrays(true);
    for (const row of rows.iterate()) {
      signal?.throwIfAborted();
      insert.run(...Object.values(row));
    }
  }
}

async function snapshot(paths: { app: string; chats: string }, filePath: string, signal?: AbortSignal) {
  const { DatabaseSync } = await import('node:sqlite');
  const output = openNodeSqliteClient(filePath);
  try {
    // The snapshot is fresh for each query. Only the projected tables are granted to the reader.
    await migrate({
      kernel: sqliteKernel({ source: output }), ledgerTable: 'content_migrations',
      steps: readable.map(({ table, columns }, index) => {
        const ddl = `CREATE TABLE ${table} (${columns.join(', ')})`;
        return { id: `000${index + 1}_${table}`, checksum: sourceChecksum({ text: ddl }), up: (kernel) => executeDdl({ kernel, ddl }) };
      }),
    }, { appName: 'Do It For Me', atomicity: 'batch' });
    const populate = output.transaction(() => {
      for (const [file, entries] of [[paths.app, app], [paths.chats, chats]] as const) {
        using source = new DatabaseSync(file, { readOnly: true });
        project(source, output, entries, signal);
      }
    });
    populate();
  } finally {
    output.close();
  }
}

export function contentReader(paths: { app: string; chats: string }): SqliteReadQuery {
  return {
    list: async () => readable,
    async query(sql, signal) {
      signal?.throwIfAborted();
      const directory = await mkdtemp(join(tmpdir(), 'difm-search-'));
      try {
        const filePath = join(directory, 'content.sqlite');
        await snapshot(paths, filePath, signal);
        return await createSqliteReadQuery({ filePath, readable }).query(sql, signal);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  };
}
