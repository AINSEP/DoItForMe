import { deepStrictEqual, match, ok, rejects, strictEqual, throws } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createInMemoryEventLog } from '@jini-ai/daemon';
import { readTraceTimeline } from '@jini-ai/provider-plugins/observability-sqlite-trace/reader';
import { createDiagnostics } from '../index.ts';
import { priorFailure } from '../dispatcher.ts';
import { openSqliteProvider, openTraceConnection, verifyTraceEntry } from './sqlite-provider.ts';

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
  const db = openTraceConnection({ path: file });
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
  } finally { db.close(); }
  const cli = fileURLToPath(new URL('trace-run.mjs', manifestUrl));
  const result = spawnSync(process.execPath, [cli, file, '--incident', incidentId], { encoding: 'utf8', env: { ...process.env, NODE_NO_WARNINGS: '1' } });
  strictEqual(result.status, 0, result.stderr);
  strictEqual(result.stderr, '');
  match(result.stdout, /draft\.save/u);
  ok(result.stdout.includes(incidentId) && !result.stdout.includes(secret));
});

test('trace transactions roll back and refuse nested ownership', async () => {
  const db = openTraceConnection({ path: ':memory:' });
  try {
    db.exec({ sql: 'CREATE TABLE events (id INTEGER PRIMARY KEY)' });
    const append = (id: number) => db.run({ sql: 'INSERT INTO events VALUES (?)', params: [id] });
    const ids = () => db.query({ sql: 'SELECT id FROM events ORDER BY id' }).map((row) => row['id']);

    await rejects(db.transaction({ work: async () => {
      append(1);
      await Promise.resolve();
      throw new Error('discard batch');
    } }), /discard batch/u);
    deepStrictEqual(ids(), []);

    await db.transaction({ work: async () => {
      append(2);
      await rejects(db.transaction({ work: () => append(3) }));
      deepStrictEqual(ids(), [2]);
    } });

    const order: string[] = [];
    await Promise.all([
      db.transaction({ work: async () => {
        order.push('first start');
        append(4);
        await Promise.resolve();
        order.push('first end');
      } }),
      db.transaction({ work: () => {
        order.push('second start');
        append(5);
      } }),
    ]);
    deepStrictEqual(order, ['first start', 'first end', 'second start']);
    deepStrictEqual(ids(), [2, 4, 5]);
  } finally { db.close(); }
});
