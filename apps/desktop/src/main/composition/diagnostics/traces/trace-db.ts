import { rmSync, statSync } from 'node:fs';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { transaction } from '@difm/storage/transaction';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { sqliteClient } from '../../../sqlite-client.ts';
import { migrateTraces } from './trace-schema.ts';
import type { TraceRow } from './trace-rows.ts';

export const traceRetention = { maxAgeMs: 7 * 24 * 60 * 60 * 1000, maxBytes: 50 * 1024 * 1024 } as const;
const timed = ['trace_operations', 'trace_errors', 'trace_db_queries', 'trace_outbound'] as const;
// SQLITE_CORRUPT and SQLITE_NOTADB. A busy lock, a permission failure or a migration mismatch never deletes the file.
const corruptCodes = new Set([11, 26]);

function corrupt(error: unknown) {
  const code = (error as { errcode?: unknown } | null)?.errcode;
  return typeof code === 'number' && corruptCodes.has(code & 0xff);
}

function openChecked(file: string) {
  const db = new DatabaseSync(file, { timeout: 2000 });
  try {
    // Must precede the first table so pruning can hand pages back without a full VACUUM.
    db.exec('PRAGMA auto_vacuum = INCREMENTAL; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL');
    const verdict = db.prepare('PRAGMA quick_check').get()?.['quick_check'];
    if (verdict !== 'ok') throw Object.assign(new Error('The trace store failed its integrity check.'), { errcode: 11 });
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** Opens traces.db; a confirmed-corrupt file (and its WAL) is deleted and recreated empty. */
export async function openTraceDb(file: string) {
  let db: DatabaseSync;
  let recreated = false;
  try {
    db = openChecked(file);
  } catch (error) {
    if (!corrupt(error)) throw error;
    for (const suffix of ['', '-wal', '-shm']) rmSync(file + suffix, { force: true });
    db = openChecked(file);
    recreated = true;
  }
  await migrateTraces({ kernel: sqliteKernel({ source: sqliteClient({ db, file }) }) });
  return { db, recreated };
}

type Bind = string | number | null;
type RowOf<K extends TraceRow['kind']> = Extract<TraceRow, { kind: K }>;
const id = (row: { traceId?: string; spanId?: string }): Bind[] => [row.traceId ?? null, row.spanId ?? null];
// One statement and one bind list per row kind.
const writers: { [K in TraceRow['kind']]: { sql: string; values: (row: RowOf<K>) => Bind[] } } = {
  operation: {
    sql: `INSERT OR REPLACE INTO trace_operations
      (span_id, trace_id, parent_span_id, name, at, duration_ms, outcome, failed, actor, origin, turn) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    values: (row) => [row.spanId, row.traceId, row.parentSpanId ?? null, row.name, row.at, row.durationMs ?? null,
      row.outcome ?? null, row.failed ? 1 : 0, row.actor ?? null, row.origin ?? null, row.turn ?? null],
  },
  error: {
    // One ID keeps its first real cause; a later real cause replaces only a synthetic placeholder.
    sql: `INSERT INTO trace_errors (error_id, at, operation, trace_id, span_id, level, label, message, stack, synthetic)
      VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(error_id) DO UPDATE SET at = excluded.at, operation = excluded.operation,
      trace_id = excluded.trace_id, span_id = excluded.span_id, level = excluded.level, label = excluded.label,
      message = excluded.message, stack = excluded.stack, synthetic = 0 WHERE trace_errors.synthetic = 1 AND excluded.synthetic = 0`,
    values: (row) => [row.errorId, row.at, row.operation, ...id(row), row.level ?? null, row.label ?? null, row.message,
      row.stack ?? null, row.synthetic ? 1 : 0],
  },
  query: {
    sql: 'INSERT INTO trace_db_queries (at, trace_id, span_id, system, operation, table_name, duration_ms, error) VALUES (?,?,?,?,?,?,?,?)',
    values: (row) => [row.at, ...id(row), row.system, row.operation ?? null, row.table ?? null, row.durationMs, row.error ?? null],
  },
  outbound: {
    sql: 'INSERT INTO trace_outbound (at, trace_id, span_id, method, target, status, duration_ms, error) VALUES (?,?,?,?,?,?,?,?)',
    values: (row) => [row.at, ...id(row), row.method, row.target, row.status ?? null, row.durationMs, row.error ?? null],
  },
};

export function writeTraceRows(db: DatabaseSync, rows: readonly TraceRow[], dropped = 0) {
  const statements = new Map<string, StatementSync>();
  const write = <K extends TraceRow['kind']>(row: RowOf<K>) => {
    const writer = writers[row.kind as K];
    const statement = statements.get(row.kind) ?? db.prepare(writer.sql);
    statements.set(row.kind, statement);
    statement.run(...writer.values(row));
  };
  transaction(db, () => {
    for (const row of rows) write(row);
    if (dropped > 0) db.prepare(`INSERT INTO trace_counters (name, value) VALUES ('dropped', ?)
      ON CONFLICT(name) DO UPDATE SET value = value + excluded.value`).run(dropped);
  });
}

function usedBytes(db: DatabaseSync, file: string) {
  const pragma = (name: string) => Number(db.prepare(`PRAGMA ${name}`).get()?.[name] ?? 0);
  let wal = 0;
  try {
    wal = statSync(file + '-wal').size;
  } catch (error) {
    // No WAL file yet counts as zero bytes.
    if ((error as NodeJS.ErrnoException | null)?.code !== 'ENOENT') throw error;
  }
  return (pragma('page_count') - pragma('freelist_count')) * pragma('page_size') + wal;
}

/** Keeps the last 7 days, then trims the oldest rows until the file is under 80% of the byte budget. */
export function pruneTraces(db: DatabaseSync, { file, now, maxAgeMs = traceRetention.maxAgeMs, maxBytes = traceRetention.maxBytes }: {
  file: string; now: number; maxAgeMs?: number; maxBytes?: number;
}) {
  const cutoff = now - maxAgeMs;
  transaction(db, () => { for (const table of timed) db.prepare(`DELETE FROM ${table} WHERE at < ?`).run(cutoff); });
  for (let round = 0; round < 8 && usedBytes(db, file) > maxBytes * 0.8; round++) {
    transaction(db, () => {
      for (const table of timed) {
        db.prepare(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} ORDER BY at LIMIT
          (SELECT max(1, count(*) / 4) FROM ${table}))`).run();
      }
    });
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  }
  db.exec('PRAGMA incremental_vacuum; PRAGMA wal_checkpoint(TRUNCATE)');
}

export type TraceCause = { errorId: string; at: number; operation: string; message: string; stack: string | null; synthetic: boolean };

/** The stored, redacted cause behind one visible error ID, read from any traces.db connection. */
export function traceCause(db: DatabaseSync, errorId: string): TraceCause | undefined {
  const row = db.prepare('SELECT error_id, at, operation, message, stack, synthetic FROM trace_errors WHERE error_id = ?').get(errorId);
  if (!row) return undefined;
  return { errorId: String(row['error_id']), at: Number(row['at']), operation: String(row['operation']),
    message: String(row['message']), stack: row['stack'] === null ? null : String(row['stack']), synthetic: row['synthetic'] === 1 };
}
