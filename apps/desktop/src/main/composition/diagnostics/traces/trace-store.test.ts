import { deepStrictEqual, ok, strictEqual } from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createNoopObservabilityPort, type ErrorReport } from '@jini-ai/core/contracts/observability';
import { makeReporter } from '../reporter.ts';
import { openTraceDb, pruneTraces, traceCause, writeTraceRows } from './trace-db.ts';
import { createTracePort, type TraceBatch } from './trace-port.ts';
import { traceDdl } from './trace-schema.ts';
import { openTraceStore } from './trace-store.ts';

const day = 24 * 60 * 60 * 1000;

function scratch() {
  const directory = mkdtempSync(path.join(tmpdir(), 'difm-traces-'));
  return { file: path.join(directory, 'traces.db'), [Symbol.dispose]: () => rmSync(directory, { recursive: true, force: true }) };
}

test('the trace schema is ledgered and every table is STRICT', () => {
  const ddl = traceDdl();
  for (const table of ['trace_operations', 'trace_errors', 'trace_db_queries', 'trace_outbound', 'trace_counters']) ok(ddl.includes(`TABLE IF NOT EXISTS ${table}`));
  strictEqual(ddl.match(/\) STRICT;/gu)?.length, 5);
});

test('an error ID keeps its redacted cause, and a real cause replaces only a synthetic one', async () => {
  using dir = scratch();
  const { db } = await openTraceDb(dir.file);
  try {
    const batches: TraceBatch[] = [];
    const traces = createTracePort({ sink: (batch) => batches.push(batch) });
    const cause = new Error('deck row read failed for sam@example.com with key sk-abcdefghijklmnopqrstuvwxyz123456');
    traces.port.reportError({ error: new Error('deck.get'), context: { operation: 'deck.get', incidentId: 'ERR-AAAA-BBBB-CCCC-DDDD' } });
    traces.flush();
    traces.port.reportError({ error: cause, context: { operation: 'deck.get', incidentId: 'ERR-AAAA-BBBB-CCCC-DDDD' } });
    traces.port.reportError({ error: new Error('later noise'), context: { operation: 'deck.get', incidentId: 'ERR-AAAA-BBBB-CCCC-DDDD' } });
    traces.flush();
    for (const batch of batches) writeTraceRows(db, batch.rows, batch.dropped);
    const stored = traceCause(db, 'ERR-AAAA-BBBB-CCCC-DDDD');
    strictEqual(stored?.synthetic, false);
    ok(stored?.message.startsWith('deck row read failed'));
    ok(!stored?.message.includes('sam@example.com'), 'PII is redacted before it is stored');
    ok(!stored?.message.includes('sk-abcdefghijklmnopqrstuvwxyz123456'), 'secrets are redacted before they are stored');
    ok(stored?.stack?.includes('trace-store.test.ts'));
  } finally { db.close(); }
});

test('operations record caller labels and correlate nested work; outbound keeps the origin only', async () => {
  using dir = scratch();
  const { db } = await openTraceDb(dir.file);
  try {
    const batches: TraceBatch[] = [];
    const traces = createTracePort({ sink: (batch) => batches.push(batch) });
    const outer = traces.port.trackOperation({ name: 'deck.create', attributes: { 'difm.actor': 'agent', 'difm.origin': 'ai-run', 'difm.turn': 'turn-1' } });
    outer.run(() => {
      traces.port.trackOutboundCall({ method: 'post', url: 'https://api.example.com/bot123:secret/send?token=x' }).end({ statusCode: 200 });
      traces.port.trackDbQuery({ system: 'sqlite' }).end({ operation: 'SELECT', table: 'office_slide_decks', error: Object.assign(new Error('near "Sam"'), { code: 'ERR_SQLITE_ERROR' }) });
    });
    outer.end({ outcome: 'failed', failed: true });
    outer.end({ outcome: 'completed', failed: false });
    traces.flush();
    for (const batch of batches) writeTraceRows(db, batch.rows);
    const operations = db.prepare('SELECT trace_id, name, failed, actor, origin, turn, outcome FROM trace_operations').all();
    strictEqual(operations.length, 1, 'a tracker ends once');
    deepStrictEqual({ ...operations[0], trace_id: undefined }, { trace_id: undefined, name: 'deck.create', failed: 1, actor: 'agent', origin: 'ai-run', turn: 'turn-1', outcome: 'failed' });
    const outbound = db.prepare('SELECT trace_id, method, target, status FROM trace_outbound').get();
    deepStrictEqual({ ...outbound }, { trace_id: operations[0]?.['trace_id'], method: 'POST', target: 'https://api.example.com', status: 200 });
    deepStrictEqual({ ...db.prepare('SELECT table_name, error FROM trace_db_queries').get() }, { table_name: 'office_slide_decks', error: 'ERR_SQLITE_ERROR' });
  } finally { db.close(); }
});

test('a full queue drops operations but keeps room for error causes, and counts what it dropped', () => {
  const batches: TraceBatch[] = [];
  const traces = createTracePort({ sink: (batch) => batches.push(batch), maxQueue: 4, errorReserve: 2, batchSize: 100 });
  for (let index = 0; index < 5; index++) traces.port.trackOperation({ name: 'files.list' }).end({ outcome: 'completed', failed: false });
  traces.port.reportError({ error: new Error('boom'), context: { operation: 'files.list', incidentId: 'ERR-1111-2222-3333-4444' } });
  traces.flush();
  deepStrictEqual(batches.map(({ rows, dropped }) => [rows.map(({ kind }) => kind), dropped]), [[['operation', 'operation', 'error'], 3]]);
});

test('pruning keeps seven days, then trims the oldest rows toward the byte budget', async () => {
  using dir = scratch();
  const { db } = await openTraceDb(dir.file);
  try {
    const now = Date.now();
    const old = { kind: 'outbound' as const, at: now - 8 * day, method: 'GET', target: 'https://example.com', durationMs: 1 };
    const rows = Array.from({ length: 2000 }, (_, index) => ({ ...old, at: now - index, target: 'https://example.com/' + 'x'.repeat(200) }));
    writeTraceRows(db, [old, ...rows]);
    pruneTraces(db, { file: dir.file, now, maxBytes: 200 * 1024 });
    const left = db.prepare('SELECT count(*) AS total, min(at) AS oldest FROM trace_outbound').get();
    ok(Number(left?.['total']) < 2000 && Number(left?.['total']) > 0, 'the newest rows survive a size prune');
    ok(Number(left?.['oldest']) > now - day, 'rows older than seven days are gone');
  } finally { db.close(); }
});

test('a corrupt traces.db is deleted and recreated, and a fresh file reports no recreation', async () => {
  using dir = scratch();
  writeFileSync(dir.file, 'this is not a database'.repeat(400));
  const first = await openTraceDb(dir.file);
  strictEqual(first.recreated, true);
  writeTraceRows(first.db, [{ kind: 'operation', spanId: 'a', traceId: 'b', name: 'deck.get', at: 1 }]);
  first.db.close();
  const second = await openTraceDb(dir.file);
  try {
    strictEqual(second.recreated, false);
    strictEqual(second.db.prepare('SELECT count(*) AS total FROM trace_operations').get()?.['total'], 1);
  } finally { second.db.close(); }
});

test('the store writes off-thread: settle commits queued rows and close releases the file', async () => {
  using dir = scratch();
  const store = openTraceStore({ file: dir.file });
  store.port.trackOperation({ name: 'deck.get', attributes: { 'difm.actor': 'agent', 'difm.origin': 'ai-run' } }).end({ outcome: 'failed', failed: true });
  store.port.reportError({ error: new Error('column index out of range'), context: { operation: 'deck.get', incidentId: 'ERR-AAAA-BBBB-CCCC-EEEE' } });
  await store.settle();
  const db = new DatabaseSync(dir.file, { readOnly: true });
  try {
    deepStrictEqual(db.prepare('SELECT name, actor FROM trace_operations').all().map((row) => ({ ...row })), [{ name: 'deck.get', actor: 'agent' }]);
    strictEqual(traceCause(db, 'ERR-AAAA-BBBB-CCCC-EEEE')?.message, 'column index out of range');
  } finally { db.close(); }
  await store.close();
});

test('an incident sends its raw cause only to the local store; egress keeps the safe exception under the same ID', () => {
  const batches: TraceBatch[] = [];
  const traces = createTracePort({ sink: (batch) => batches.push(batch) });
  const sent: ErrorReport[] = [];
  const egress = { ...createNoopObservabilityPort({}), reportError: (report: ErrorReport) => { sent.push(report); return true; } };
  const { reporter } = makeReporter({ ports: { observability: egress, traces: traces.port }, version: '0.0.0', persist: () => undefined });
  const { errorId } = reporter.record({ operation: 'memory.delete', step: 'memory.delete', error: new Error('no such row: memory 42 for Sam Rivera') });
  traces.flush();
  const local = batches.flatMap(({ rows }) => rows).find((row) => row.kind === 'error');
  strictEqual(local?.kind === 'error' && local.errorId, errorId);
  ok(local?.kind === 'error' && local.message.startsWith('no such row'));
  strictEqual(sent.length, 1);
  strictEqual(sent[0]?.context.incidentId, errorId);
  ok(!(sent[0]?.error instanceof Error && sent[0].error.message.includes('no such row')), 'egress never sees the message');
});
