import { deepStrictEqual, match, ok, rejects, strictEqual, throws } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createNoopObservabilityPort, type ErrorReport } from '@jini-ai/core/contracts/observability';
import { createInMemoryEventLog } from '@jini-ai/daemon';
import type { SqliteTraceDiagnostic } from '@jini-ai/provider-plugins/observability-sqlite-trace/server';
import { readTraceTimeline } from '@jini-ai/provider-plugins/observability-sqlite-trace/reader';
import { createDiagnostics } from '../index.ts';
import { priorFailure } from '../dispatcher.ts';
import { withOwnedKernelTransaction } from '@jini-ai/db/kernel';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { sqliteClient } from '../../../sqlite-client.ts';
import { openSqliteProvider, verifyTraceEntry } from './sqlite-provider.ts';

const manifestUrl = new URL(import.meta.resolve('@jini-ai/provider-plugins/observability-sqlite-trace'));

test('the published trace entry matches the catalog and manifest, and changed bytes are refused', () => {
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'));
  const catalog = JSON.parse(readFileSync(new URL(import.meta.resolve('@jini-ai/plugin-catalog/catalog')), 'utf8'));
  const published = catalog.find(({ id }: { id: string }) => id === manifest.id);
  strictEqual(published.expectedDigests['server/index.mjs'], manifest.integrity['server/index.mjs']);
  const bytes = readFileSync(new URL('server/index.mjs', manifestUrl));
  verifyTraceEntry(manifest, bytes);
  throws(() => verifyTraceEntry(manifest, Buffer.concat([bytes, Buffer.from(' ')])), /integrity mismatch/u);
  throws(() => verifyTraceEntry({ ...manifest, integrity: {} }, bytes), /integrity mismatch/u);
});

test('opens the SQLite trace provider advertised by the installed manifest', async () => {
  const provider = await openSqliteProvider({
    path: ':memory:', scenario: 'fixture', commit: 'fixture', exactSecrets: [],
    onFailure: ({ error }) => { throw error; },
  });
  try {
    strictEqual(typeof provider.sink.record, 'function');
    strictEqual(typeof provider.port.trackOperation, 'function');
  } finally { await provider.close(); }
});

test('committed run events and a failed command share a tagged timeline and CLI readback', async (t) => {
  const userData = mkdtempSync(path.join(tmpdir(), 'difm-sqlite-provider-'));
  t.after(() => rmSync(userData, { recursive: true, force: true }));
  const scenario = 'draft-save';
  const commit = 'fed0123';
  const secret = 'host-provided-exact-secret';
  const diagnostics = await createDiagnostics({ userData, version: '0.0.0', isPackaged: false,
    env: { DIFM_AI_TRACE: '1', DIFM_AI_TRACE_SCENARIO: scenario, DIFM_AI_TRACE_COMMIT: commit, DIFM_AG_UI_EXTERNAL_TOKEN: secret } });
  const log = diagnostics.traceEvents(createInMemoryEventLog({}));
  const runId = 'fixture-run';
  try {
    await log.append({ runId, event: 'start', data: { agentId: 'fixture' } });
    await log.append({ runId, event: 'agent', data: { type: 'text_delta', text: secret } });
    await rejects(diagnostics.dispatch('draft.save', () => { throw new Error('failed with ' + secret); },
      { actor: 'agent', origin: 'ai-run', turn: runId }), (error: unknown) => priorFailure(error)?.kind === 'incident');
    await log.append({ runId, event: 'end', data: { status: 'failed', code: 1 } });
  } finally { await diagnostics.closeTraces(); }
  const incidentId = diagnostics.log.list(1)[0]?.id;
  ok(incidentId);
  const file = path.join(userData, 'trace.sqlite');
  const connection = new DatabaseSync(file, { readOnly: true });
  const db: Parameters<typeof readTraceTimeline>[0]['db'] = {
    query: ({ sql, params = [] }) => connection.prepare(sql).all(...params),
  };
  try {
    const timeline = await readTraceTimeline({ db, by: { incidentId } });
    strictEqual(timeline.run.length, 1);
    const row = timeline.run[0]!;
    deepStrictEqual([row['run_id'], row['app'], row['scenario'], row['commit']], [runId, 'DoItForMe', scenario, commit]);
    ok(timeline.events.some((event) => event.kind === 'error' && event['error_id'] === incidentId));
    ok(!JSON.stringify(timeline).includes(secret));
    const missing = await readTraceTimeline({ db, by: { runId: 'unknown-run' } });
    ok(missing.notice);
    deepStrictEqual([missing.traces, missing.run, missing.events], [[], [], []]);
  } finally { connection.close(); }
  const cli = fileURLToPath(new URL('trace-run.mjs', manifestUrl));
  const result = spawnSync(process.execPath, [cli, file, '--incident', incidentId], { encoding: 'utf8', env: { ...process.env, NODE_NO_WARNINGS: '1' } });
  strictEqual(result.status, 0, result.stderr);
  strictEqual(result.stderr, '');
  match(result.stdout, /draft\.save/u);
  ok(result.stdout.includes(incidentId) && !result.stdout.includes(secret));
});

test('trace transactions roll back and refuse nested ownership', async () => {
  const file = ':memory:';
  const db = new DatabaseSync(file);
  const kernel = sqliteKernel({ source: sqliteClient({ db, file }) });
  /** Only for a privately owned connection whose caller serializes work across awaits. */
  const transaction = <T>({ work }: { work: () => T | Promise<T> }) =>
    withOwnedKernelTransaction({ kernel, work: async () => work() });
  try {
    db.exec('CREATE TABLE events (id INTEGER PRIMARY KEY)');
    const append = (id: number) => db.prepare('INSERT INTO events VALUES (?)').run(id);
    const ids = () => db.prepare('SELECT id FROM events ORDER BY id').all().map((row) => row['id']);

    await rejects(transaction({ work: async () => {
      append(1);
      await Promise.resolve();
      throw new Error('discard batch');
    } }), /discard batch/u);
    deepStrictEqual(ids(), []);

    await transaction({ work: async () => {
      append(2);
      await rejects(transaction({ work: () => append(3) }));
      deepStrictEqual(ids(), [2]);
    } });

    const order: string[] = [];
    await Promise.all([
      transaction({ work: async () => {
        order.push('first start');
        append(4);
        await Promise.resolve();
        order.push('first end');
      } }),
      transaction({ work: () => {
        order.push('second start');
        append(5);
      } }),
    ]);
    deepStrictEqual(order, ['first start', 'first end', 'second start']);
    deepStrictEqual(ids(), [2, 4, 5]);
  } finally { db.close(); }
});

function traceFile(t: TestContext) {
  const directory = mkdtempSync(path.join(tmpdir(), 'difm-sqlite-provider-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return path.join(directory, 'trace.sqlite');
}

async function providerAt(file: string, failures: SqliteTraceDiagnostic[]) {
  return openSqliteProvider({ path: file, scenario: 'fixture', commit: 'fixture', exactSecrets: [],
    onFailure: (failure) => failures.push(failure) });
}

test('a failed provider migration rolls back its DDL and a later write can retry', async (t) => {
  const file = traceFile(t);
  using db = new DatabaseSync(file);
  db.exec('CREATE VIEW errors AS SELECT 1');
  const failures: SqliteTraceDiagnostic[] = [];
  const provider = await providerAt(file, failures);
  t.after(provider.close);
  const report = (incidentId: string) => provider.port.reportError({
    error: new Error('fixture cause'), context: { operation: 'deck.get', incidentId },
  });

  // Disposing drains the observability lease, including the rejected migration.
  report('ERR-AAAA-BBBB-CCCC-DDDD');
  await provider.close();
  strictEqual(failures.length, 1);
  const failure = failures[0]!;
  deepStrictEqual([failure.kind, failure['db.sqlite.error_code']], ['migration_failed', 1]);
  strictEqual(String(failure.error),
    'Error: SQLite trace could not prepare the schema: schema migration failed (code 1). The batch was dropped.');
  strictEqual(db.prepare('PRAGMA user_version').get()?.['user_version'], 0);
  deepStrictEqual(db.prepare('SELECT name FROM sqlite_master ORDER BY name').all().map((row) => row['name']), ['errors']);

  db.exec('DROP VIEW errors');
  const retry = await providerAt(file, failures);
  try {
    retry.port.reportError({ error: new Error('retry succeeded'), context: { operation: 'deck.get', incidentId: 'ERR-AAAA-BBBB-CCCC-EEEE' } });
  } finally { await retry.close(); }
  strictEqual(failures.length, 1);
  strictEqual(db.prepare('PRAGMA user_version').get()?.['user_version'], 5);
  strictEqual(db.prepare("SELECT strict FROM pragma_table_list WHERE name = 'errors'").get()?.['strict'], 1);
  deepStrictEqual(db.prepare('SELECT message FROM errors').all().map((row) => row['message']), ['retry succeeded']);
});

test('an incident shares its ID with egress and keeps a correlated, redacted local cause', async (t) => {
  const file = traceFile(t);
  const secrets = ['sam@example.com', 'sk-abcdefghijklmnopqrstuvwxyz123456', 'fixture-host-secret'];
  const sent: ErrorReport[] = [];
  const observability = { ...createNoopObservabilityPort({}), reportError: (report: ErrorReport) => { sent.push(report); return true; } };
  const diagnostics = await createDiagnostics({ userData: path.dirname(file), version: '0.0.0', ports: { observability }, isPackaged: false,
    env: { DIFM_AI_TRACE: '1', DIFM_AG_UI_EXTERNAL_TOKEN: secrets[2] } });
  const { errorId } = diagnostics.record({ operation: 'memory.delete', error: new Error('no such row: ' + secrets.join(' ')) });
  const trace = diagnostics.incidentSpan(errorId);
  await diagnostics.closeTraces();

  ok(trace);
  using db = new DatabaseSync(file, { readOnly: true });
  const local = db.prepare('SELECT error_id, trace_id, span_id, message, stack FROM errors').get();
  ok(local);
  deepStrictEqual([local['error_id'], local['trace_id'], local['span_id']], [errorId, trace.traceId, trace.spanId]);
  match(String(local['message']), /^no such row:/u);
  match(String(local['stack']), /sqlite-provider\.test\.ts/u);
  for (const secret of secrets) {
    ok(!String(local['message']).includes(secret));
    ok(!String(local['stack']).includes(secret));
  }
  strictEqual(sent.length, 1);
  strictEqual(sent[0]?.context.incidentId, errorId);
  const exported = sent[0]?.error;
  ok(exported instanceof Error);
  strictEqual(exported.message, 'Do It For Me diagnostic incident');
  ok(!exported.stack?.includes('no such row'));
});

test('shutdown drains spans and causes, releases the WAL and ignores late writes', async (t) => {
  const file = traceFile(t);
  const setup = new DatabaseSync(file);
  try { setup.exec('PRAGMA journal_mode = WAL'); }
  finally { setup.close(); }
  const failures: SqliteTraceDiagnostic[] = [];
  const provider = await providerAt(file, failures);
  t.after(provider.close);
  const labels = { 'difm.actor': 'agent', 'difm.origin': 'ai-run', 'difm.turn': 'turn-1' };
  const parent = provider.port.trackOperation({ name: 'deck.create', attributes: labels });
  const incidentId = 'ERR-AAAA-BBBB-CCCC-EEEE';
  parent.run(() => {
    provider.port.trackOutboundCall({ method: 'POST', url: 'https://user:pass@api.example.com/bot123:secret/send?token=x' }).end({ statusCode: 200 });
    provider.port.trackDbQuery({ system: 'sqlite' }).end({
      operation: 'SELECT', table: 'office_slide_decks', error: Object.assign(new Error('near "Sam"'), { code: 'ERR_SQLITE_ERROR' }),
    });
    provider.port.reportError({ error: new Error('column index out of range'), context: { operation: 'deck.create', incidentId } });
  });
  parent.end({ outcome: 'failed', failed: true });
  parent.end({ outcome: 'completed', failed: false });
  await Promise.all([provider.close(), provider.close()]);
  provider.port.trackOperation({ name: 'late' }).end({ outcome: 'completed', failed: false });

  deepStrictEqual(failures, []);
  strictEqual(existsSync(file + '-wal'), false);
  using db = new DatabaseSync(file, { readOnly: true });
  assertSpans(db, labels);
  const incident = db.prepare('SELECT error_id, trace_id, span_id, message FROM errors').get();
  deepStrictEqual({ ...incident }, { error_id: incidentId, trace_id: parent.traceIds?.()?.traceId,
    span_id: parent.traceIds?.()?.spanId, message: 'column index out of range' });
});

function assertSpans(db: DatabaseSync, labels: Record<string, string>) {
  const spans = db.prepare('SELECT * FROM spans ORDER BY kind').all();
  deepStrictEqual(spans.map((row) => row['kind']), ['db.query', 'http.outbound', 'operation']);
  const [query, outbound, operation] = spans;
  ok(query && outbound && operation);
  deepStrictEqual([operation['name'], operation['outcome'], operation['failed']], ['deck.create', 'failed', 1]);
  deepStrictEqual(JSON.parse(String(operation['attributes'])), labels);
  for (const child of [query, outbound]) {
    strictEqual(child['trace_id'], operation['trace_id']);
    strictEqual(child['parent_span_id'], operation['span_id']);
  }
  deepStrictEqual(JSON.parse(String(outbound['attributes'])), {
    'http.request.method': 'POST', 'url.scheme': 'https', 'server.address': 'api.example.com', 'http.response.status_code': 200,
  });
  deepStrictEqual(JSON.parse(String(query['attributes'])), {
    'db.system': 'sqlite', 'db.operation': 'SELECT', 'db.table': 'office_slide_decks', 'db.sqlite.error_code': 'ERR_SQLITE_ERROR',
  });
  deepStrictEqual([query['failed'], query['error_type'], query['error_message']], [1, 'Error', null]);
}

test('the provider reports corrupt storage without replacing its bytes', async (t) => {
  const file = traceFile(t);
  const corrupt = Buffer.from('not a SQLite database'.repeat(400));
  writeFileSync(file, corrupt);
  const failures: SqliteTraceDiagnostic[] = [];
  const provider = await providerAt(file, failures);
  try {
    provider.port.reportError({ error: new Error('fixture error'), context: { operation: 'deck.get' } });
  } finally { await provider.close(); }

  strictEqual(failures.length, 1);
  const failure = failures[0]!;
  deepStrictEqual([failure.kind, failure['db.sqlite.error_code']], ['database_corrupt', 26]);
  match(String(failure.error), /trace database is corrupt or is not a SQLite database \(code 26\)/u);
  deepStrictEqual(readFileSync(file), corrupt);
});

test('a real trace cause replaces a placeholder once per incident', async (t) => {
  const file = traceFile(t);
  const failures: SqliteTraceDiagnostic[] = [];
  const incidentId = 'ERR-AAAA-BBBB-CCCC-DDDD';
  const placeholder = await providerAt(file, failures);
  try {
    placeholder.port.reportError({ error: new Error('placeholder'), context: { operation: 'deck.get', incidentId, synthetic: true } });
  } finally { await placeholder.close(); }

  using db = new DatabaseSync(file, { readOnly: true });
  const storedCause = db.prepare('SELECT message, synthetic FROM errors WHERE error_id = ?');
  deepStrictEqual(storedCause.all(incidentId).map((row) => [row['message'], row['synthetic']]), [['placeholder', 1]]);

  const provider = await providerAt(file, failures);
  try {
    provider.port.reportError({ error: new Error('first cause'), context: { operation: 'deck.get', incidentId } });
    provider.port.reportError({ error: new Error('second cause'), context: { operation: 'deck.get', incidentId } });
  } finally { await provider.close(); }

  deepStrictEqual(failures, []);
  deepStrictEqual(storedCause.all(incidentId).map((row) => [row['message'], row['synthetic']]), [['first cause', 0]]);
});

test('a schema newer than the provider reports a structured migration failure', async (t) => {
  const file = traceFile(t);
  {
    using db = new DatabaseSync(file);
    db.exec('PRAGMA user_version = 999');
  }
  const original = readFileSync(file);
  const failures: SqliteTraceDiagnostic[] = [];
  const provider = await providerAt(file, failures);
  try {
    provider.port.reportError({ error: new Error('fixture error'), context: { operation: 'deck.get' } });
  } finally { await provider.close(); }

  strictEqual(failures.length, 1);
  const failure = failures[0]!;
  deepStrictEqual([failure.kind, failure['db.sqlite.error_code']], ['migration_failed', 'sqlite_trace_unsupported_schema']);
  deepStrictEqual(readFileSync(file), original);
});
