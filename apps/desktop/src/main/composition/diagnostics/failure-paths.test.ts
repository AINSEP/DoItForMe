import { startNotificationOutbox } from '../bridges/notification-outbox.ts';
import { FILES_CHANNELS } from '@difm/contracts/files';
import { readInvocation } from '../../../web-host/request-files.ts';
import { bindTaskEventLinks } from '../bridges/task-event-links.ts';
import { bindEventLinkVault } from '../bridges/vault-event-links.ts';
import { CommandRegistry } from '@difm/commands';
import { registerScheduleCatalog } from '@difm/tasks/tools';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import { randomUUID } from 'node:crypto';
import { migrateScheduler } from '@difm/scheduler/sqlite';
import { createDesktopSchedules, createTaskService, desktopTaskState, type ScheduledEngine } from '@difm/tasks/adapters';
import { initializeAppStorage, migrateAppStorage } from '../../app-storage-migrations.ts';
import { imageProcessor } from '@difm/library-media/adapters';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { bindLoopbackWebhook } from '../transport/loopback-webhook.ts';
import { createDiagnostics } from './index.ts';

async function fixture(t: TestContext) {
  const userData = await mkdtemp(join(tmpdir(), 'failure-paths-'));
  const diagnostics = await createDiagnostics({ userData, version: 'test', role: 'site-server' });
  t.after(async () => {
    await diagnostics.closeTraces();
    await rm(userData, { recursive: true, force: true });
  });
  const reader = diagnostics.localObservability!.reader;
  async function incident(pattern: RegExp) {
    const groups = await reader.readErrorGroups!({});
    assert.equal(groups.rows.length, 1);
    const { rows } = await reader.readErrorOccurrences!({ groupId: groups.rows[0]!.groupId });
    assert.equal(rows.length, 1);
    const row = rows[0]!;
    assert.match(row.message ?? '', pattern);
    assert.doesNotMatch(JSON.stringify(row), /private-fixture-value/u);
    assert.ok(row.traceId, row.operation);
    assert.ok(row.spanId, row.operation);
    return row;
  }
  return { userData, diagnostics, incident, reader };
}

test('a rejected write leaves the original value intact and one incident', async t => {
  const { userData, diagnostics, incident } = await fixture(t);
  const { db } = openDesktopDatabase({ userData, name: 'app.db' }, { diagnostics });
  t.after(() => db.close());
  db.exec('CREATE TABLE items (id INTEGER PRIMARY KEY, body TEXT)');
  const save = db.prepare('INSERT INTO items VALUES (1, ?)');
  save.run('original');
  await assert.rejects(diagnostics.dispatch('items.save', () => save.run('private-fixture-value')), /Retry/u);
  assert.equal(db.prepare('SELECT body FROM items').get()?.['body'], 'original');
  await incident(/UNIQUE constraint failed/u);
});

test('a missing file produces one failed action', async t => {
  const { userData, diagnostics, incident } = await fixture(t);
  await assert.rejects(diagnostics.dispatch('library.read', () => readFile(join(userData, 'missing'))), /Retry/u);
  await incident(/ENOENT/u);
});

test('a child process failure keeps its exit reason', async t => {
  const { diagnostics, incident } = await fixture(t);
  await assert.rejects(diagnostics.dispatch('engine.probe', () =>
    promisify(execFile)(process.execPath, ['-e', 'console.error("Engine unavailable"); process.exitCode = 7'])), /Retry/u);
  await incident(/Engine unavailable/u);
});

async function listen(t: TestContext) {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return { server, port: address.port };
}

test('a listener startup failure is traced and the timer retries after the port is freed', async t => {
  const { diagnostics, incident } = await fixture(t);
  const { server, port } = await listen(t);
  const listener = bindLoopbackWebhook({ port, active: () => true, signal: new AbortController().signal,
    dispatch: async () => ({ status: 204 }),
    report: (operation, error) => diagnostics.record({ operation: 'webhook.' + operation, error }) });
  t.after(async () => { listener.stop(); await listener.drain(); });
  for (let i = 0; i < 100 && !listener.problem(); i++) await delay(10);
  assert.match(listener.problem() ?? '', /Could not open/u);
  server.close();
  for (let i = 0; i < 100 && !listener.origin(); i++) await delay(50);
  assert.equal(listener.problem(), null);
  assert.equal((await fetch('http://127.0.0.1:' + port)).status, 204);
  await incident(/EADDRINUSE|already in use/u);
});

test('an image worker reports invalid input and accepts the next request', async t => {
  const { diagnostics, incident } = await fixture(t);
  await assert.rejects(diagnostics.dispatch('image.render', () => imageProcessor.renderSvg('invalid')), /Retry/u);
  await incident(/unsupported|invalid|corrupt/u);
  const result = await imageProcessor.renderSvg('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
  assert.ok(result);
});

test('a dropped connection keeps the outbound call and one incident', async t => {
  const { diagnostics, incident, reader } = await fixture(t);
  const { server, port } = await listen(t);
  server.on('request', req => req.socket.destroy());
  const request = diagnostics.observeFetch(fetch);
  await assert.rejects(diagnostics.dispatch('library.download', () =>
    request('http://127.0.0.1:' + port + '/private-fixture-value')), /Retry/u);
  await incident(/fetch failed/u);
  const calls = await reader.readTimings({ kinds: ['http.outbound'] });
  assert.equal(calls.rows[0]?.count, 1);
  assert.doesNotMatch(JSON.stringify(calls), /private-fixture-value/u);
});

async function scheduled(t: TestContext, runEngine: ScheduledEngine, watch = false, rejectCommit = false) {
  const local = await fixture(t);
  const { userData, diagnostics } = local;
  const file = join(userData, 'app.db');
  const { db } = openDesktopDatabase({ userData, name: 'app.db' }, { diagnostics });
  t.after(() => db.close());
  migrateScheduler({ db });
  diagnostics.bindTraceDatabase?.(db, file);
  if (rejectCommit) db.exec("CREATE TRIGGER reject_entry BEFORE INSERT ON scheduler_run_entries BEGIN SELECT RAISE(ABORT, 'Entry write failed'); END");
  await migrateAppStorage({ db, file });
  const source = await listen(t);
  source.server.on('request', req => req.socket.destroy());
  const readWeb = async () => diagnostics.observeFetch(fetch)('http://127.0.0.1:' + source.port);
  const schedules = createDesktopSchedules({
    db, runEngine, readWeb, report: diagnostics.record, jobSignals: diagnostics.jobSignals, observability: diagnostics.queryObservability,
    engines: () => [{ id: 'fixture', name: 'Fixture' }], historyReady: Promise.resolve(),
    changed: () => {}, packages: { list: () => [] }, deliveryTargets: () => [],
    trash: { live: '1', register: () => {}, importDeleted: () => {} },
    createDelivery: () => ({ record: () => {}, status: () => undefined }),
  } as unknown as Parameters<typeof createDesktopSchedules>[0]);
  t.after(() => schedules.close());
  const { id } = schedules.save({ input: watch ? {
    name: 'Feed', timing: { kind: 'hourly', minute: 0 }, timezone: 'UTC', enabled: true, catchUp: true,
    job: { kind: 'model-free', handler: 'watch-feed', input: {
      url: 'https://example.invalid/feed', everyMinutes: 60, top: 5, keywords: [], fallbackUrls: [],
    } },
    limits: { timeMs: 60_000, tokens: 0, costMicros: 0 },
  } : {
    name: 'Daily report', timing: { kind: 'hourly', minute: 0 }, timezone: 'UTC', enabled: true, catchUp: true,
    job: { kind: 'agent', handler: 'run-prompt', input: { engine: 'fixture', prompt: 'private-fixture-value' } },
    limits: { timeMs: 60_000, tokens: 6144, costMicros: 0 },
  } });
  const registry: DesktopRegistry = new CommandRegistry({
    newId: randomUUID, now: Date.now, log: () => {}, run: diagnostics.dispatch,
    approve: async () => true,
  });
  registerScheduleCatalog(schedules, { registry, navigate: () => {}, watchTrashPreview: () => assert.fail() });
  const result = watch
    ? await registry.invoke('watch.run_now', { id }, { ...userCall(), actor: 'agent', origin: 'ai-run' })
    : await registry.invoke('schedule.run', { id, wait: true }, userCall());
  assert.ok(result && typeof result === 'object' && 'status' in result);
  const [run] = schedules.history({ id, limit: 1 });
  const { rows } = await local.reader.readJobs!({});
  assert.equal(rows.length, 1);
  assert.doesNotMatch(JSON.stringify(rows), /private-fixture-value/u);
  assert.equal(result.status, run?.status);
  return { ...local, run: run!, job: rows[0]! };
}

test('a failed schedule identifies its reason and the failed operation', async t => {
  const { run, job, incident, reader } = await scheduled(t, async () => { throw new Error('Engine unavailable'); });
  assert.equal(run.summary, 'Engine unavailable');
  assert.equal(job.state, 'failed');
  assert.equal(Reflect.get(job, 'reason'), run.summary);
  const row = await incident(/Engine unavailable/u);
  const timings = await reader.readTimings({});
  assert.equal(timings.rows.find(item => item.name === 'schedule.run')?.failed, 1);
  const operation = timings.rows.find(item => item.name === 'schedule.run_job');
  const { spans } = await reader.readTraceSpans!({ traceId: row.traceId! });
  assert.ok(spans.some(span => span.spanId === row.spanId && span.name === 'schedule.run_job' && span.failed));
  assert.deepEqual([job.errorCode, job.traceId, operation?.failed], ['schedule.run_job', row.traceId, 1]);
});

test('a scheduled token stop agrees with the cancelled engine run', async t => {
  const { run, job } = await scheduled(t, async ({ context }) => {
    context.reserve({ tokens: 6145, costMicros: 0 });
    return 'unreachable';
  });
  assert.equal(run.status, 'limited');
  assert.equal(run.summary, 'Token limit reached.');
  assert.equal(Reflect.get(job, 'reason'), run.summary);
  assert.equal(job.errorCode, 'limited');
  assert.equal(job.state, 'canceled');
});

test('a failed watch returns its history and counts the waiting command as failed', async t => {
  const { run, reader, job } = await scheduled(t, async () => assert.fail(), true);
  assert.equal(Reflect.get(job, 'reason'), run.summary);
  assert.equal(run.status, 'failed');
  const timings = await reader.readTimings({});
  assert.equal(timings.rows.find(item => item.name === 'watch.run_now')?.failed, 1);
});

async function eventLinks(t: TestContext, port: number) {
  const { diagnostics, userData, incident } = await fixture(t);
  const { db } = openDesktopDatabase({ userData, name: 'app.db' }, { diagnostics });
  t.after(() => db.close());
  await initializeAppStorage({ db, file: join(userData, 'app.db'), report: diagnostics.record });
  const vault = bindEventLinkVault({ userData, diagnostics });
  t.after(() => vault.close());
  const runtime = bindTaskEventLinks({ db, configuredPort: String(port), secrets: vault.keys,
    tasks: createTaskService({ db, liveTask: '1', changed: () => {}, pluginState: () => desktopTaskState }), changed: () => {}, report: diagnostics.record });
  t.after(runtime.close);
  const id = randomUUID();
  runtime.links.add(id, { name: 'private-fixture-value', targetId: 'to-do',
    profile: 'standard', fields: { title: 'title', fallbackTitle: 'Task' } });
  runtime.listener.sync();
  return { runtime, db, incident, id };
}

test('event links report one port conflict across retries and recover automatically', async t => {
  const { server, port } = await listen(t);
  const { runtime, incident } = await eventLinks(t, port);
  for (let i = 0; i < 100 && !runtime.listener.problem(); i++) await delay(10);
  assert.match(runtime.listener.problem() ?? '', /Could not open/u);
  await delay(2200);
  server.close();
  for (let i = 0; i < 100 && !runtime.listener.origin(); i++) await delay(50);
  assert.ok(runtime.listener.origin());
  assert.equal(runtime.listener.problem(), null);
  await incident(/EADDRINUSE|already in use/u);
});

test('a failed startup migration closes the database and leaves one failed step', async t => {
  const { diagnostics, userData, incident, reader } = await fixture(t);
  const { db } = openDesktopDatabase({ userData, name: 'app.db' }, { diagnostics });
  db.exec('PRAGMA query_only = ON');
  await assert.rejects(initializeAppStorage({ db, file: join(userData, 'app.db'), report: diagnostics.record }));
  assert.equal(db.isOpen, false);
  const row = await incident(/read.?only|migration/iu);
  const { spans } = await reader.readTraceSpans!({ traceId: row.traceId! });
  assert.ok(spans.some(span => span.name === 'storage.app.migrate' && span.failed));
});

test('an event link lookup failure returns a fixed response and reports the storage cause', async t => {
  const { server, port } = await listen(t);
  server.close();
  const { runtime, db, incident, id } = await eventLinks(t, port);
  for (let i = 0; i < 100 && !runtime.listener.origin(); i++) await delay(10);
  db.exec('ALTER TABLE task_event_links RENAME TO offline');
  const res = await fetch(runtime.address(id), { method: 'POST', body: 'private-fixture-value' });
  db.exec('ALTER TABLE offline RENAME TO task_event_links');
  assert.equal(res.status, 503);
  assert.equal(await res.text(), '');
  await incident(/no such table/u);
});

test('an unavailable event link reports the cause without keeping the incoming body', async t => {
  const { server, port } = await listen(t);
  server.close();
  const { runtime, incident, id } = await eventLinks(t, port);
  for (let i = 0; i < 100 && !runtime.listener.origin(); i++) await delay(10);
  const res = await fetch(runtime.address(id), { method: 'POST', body: 'private-fixture-value' });
  assert.equal(res.status, 503);
  assert.equal(await res.text(), '');
  await incident(/Event link credential is unavailable/u);
});

test('listener polling survives an unavailable links table', async t => {
  const { server, port } = await listen(t);
  server.close();
  const { runtime, db, incident } = await eventLinks(t, port);
  for (let i = 0; i < 100 && !runtime.listener.origin(); i++) await delay(10);
  db.exec('ALTER TABLE task_event_links RENAME TO offline');
  try { runtime.listener.sync(); runtime.listener.sync(); }
  finally { db.exec('ALTER TABLE offline RENAME TO task_event_links'); }
  assert.match(runtime.listener.problem() ?? '', /check/u);
  runtime.listener.sync();
  assert.equal(runtime.listener.problem(), null);
  await incident(/no such table/u);
});

test('an upload staging failure reports a storage problem and the next attempt succeeds', async t => {
  const { userData, diagnostics, incident } = await fixture(t);
  const { server, port } = await listen(t);
  let directory = join(userData, 'private-fixture-value');
  server.on('request', (req, res) => {
    void diagnostics.dispatch('http.bridge.rpc', () => readInvocation({ req, channel: FILES_CHANNELS.drop, directory }))
      .then(async ({ files }) => res.end(await readFile(files[0]!)), (error: Error) => res.end(error.message));
  });
  const form = new FormData();
  form.append('request', '{}');
  form.append('file', new Blob(['original']), 'private-fixture-value.txt');
  const send = async () => (await fetch('http://127.0.0.1:' + port, { method: 'POST', body: form })).text();
  const failure = await send();
  directory = userData;
  assert.equal(await send(), 'original');
  assert.match(failure, /could not save the uploaded file/u);
  assert.match(failure, /Retry/u);
  await incident(/ENOENT/u);
});

test('notification storage reports one outage over worker restarts and recovers', { timeout: 20000 }, async t => {
  const { userData, diagnostics, incident } = await fixture(t);
  const directory = join(userData, 'unavailable');
  const file = join(directory, 'app.db');
  const worker = startNotificationOutbox(file, diagnostics.record);
  t.after(worker.stop);
  const recover = () => worker.outbox.recoverExpired({ scope: 'fixture', nowIso: new Date().toISOString(), limit: 1 });
  // Restart timers are unreferenced so they cannot keep a closing desktop alive.
  const keepAlive = setTimeout(() => {}, 20000);
  t.after(() => clearTimeout(keepAlive));
  await assert.rejects(recover(), /unable to open database/iu);
  await assert.rejects(recover(), /unable to open database/iu);
  const { db } = openDesktopDatabase({ userData: directory, name: 'app.db' }, { diagnostics });
  t.after(() => db.close());
  await initializeAppStorage({ db, file, report: diagnostics.record });
  assert.equal(await recover(), 0);
  await incident(/unable to open database/iu);
});

test('a failed result write keeps the storage incident on the scheduled job', async t => {
  const { run, job, reader, incident } = await scheduled(t, async () => 'Completed draft', false, true);
  assert.equal(run.status, 'failed');
  assert.equal(run.summary, 'Could not save the run result.');
  const row = await incident(/Entry write failed/u);
  const { spans } = await reader.readTraceSpans!({ traceId: job.traceId! });
  const operation = spans.find(span => span.name === 'schedule.run_job');
  assert.ok(operation?.failed);
  assert.equal(row.spanId, operation.spanId);
});
