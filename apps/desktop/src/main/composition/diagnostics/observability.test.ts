import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { hostname, tmpdir, totalmem, userInfo } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import type { CommandCaller } from '@difm/contracts';
import { bindObservabilityTools } from './observability-tools.ts';
import { createInMemoryEventLog } from '@jini-ai/daemon';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { createChatDatabase } from '../../chat-database.ts';
import { createDiagnostics } from './index.ts';
import { createObservabilityRoutes } from './observability-routes.ts';
import { observabilityPath } from '../../../contracts/observability.ts';
import { bindEventLinkVault } from '../bridges/vault-event-links.ts';
import { bindMessagingVault } from '../bridges/vault-messaging.ts';
import { transcribeRecording } from '../bridges/library-transcription.ts';

test('local observability finds a masked server error by its reference and passes its self-test', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'difm-observability-'));
  const diagnostics = await createDiagnostics({ userData, version: 'test', role: 'site-server' });
  try {
    const server = diagnostics.localObservability!;
    const email = 'example-person@example.invalid';
    const { errorId } = diagnostics.record({ operation: 'diagnostics.fixture', error: new Error('Fixture failure for ' + email) });
    const recorded = await server.reader.readError!({ errorId });
    assert.match(recorded.row?.message ?? '', /Fixture failure/u);
    assert.ok(!JSON.stringify(recorded).includes(email));
    const selfTest = await server.selfTest!();
    assert.deepEqual([selfTest.saved, selfTest.readBack, selfTest.secretMasked, selfTest.emailMasked], Array(4).fill('pass'));
    assert.deepEqual(await server.exportStatus(), []);
  } finally {
    await diagnostics.closeTraces();
    await rm(userData, { recursive: true, force: true });
  }
});

async function localDiagnostics(t: TestContext) {
  const userData = await mkdtemp(join(tmpdir(), 'difm-observability-'));
  const diagnostics = await createDiagnostics({ userData, version: 'test', role: 'site-server' });
  t.after(async () => {
    await diagnostics.closeTraces();
    await rm(userData, { recursive: true, force: true });
  });
  return { userData, diagnostics, reader: diagnostics.localObservability!.reader };
}

test('channel and event link saves appear in the trace database timings', async (t) => {
  const { diagnostics, reader, userData } = await localDiagnostics(t);
  const channel = bindMessagingVault({ userData, id: 'fixture', binding: 'fixture', diagnostics });
  const link = bindEventLinkVault({ userData, diagnostics });
  const account = { id: 'account', label: 'Fixture channel' };
  const credential = 'private-fixture-credential';
  const insertCount = async () => (await reader.readTimings({ kinds: ['db.query'] })).rows
    .filter(({ name }) => name.includes('insert')).reduce((count, row) => count + row.count, 0);
  try {
    const before = await insertCount();
    await diagnostics.dispatch('messaging.save', () => channel.save({ account, credential }));
    assert.equal(await channel.open({ account }), credential);
    const afterChannel = await insertCount();
    assert.ok(afterChannel > before);
    await diagnostics.dispatch('event-link.create', () => link.create('fixture', 'standard'));
    assert.deepEqual(await link.status('fixture'), { unseen: true, overlap: false });
    assert.ok(await insertCount() > afterChannel);
    assert.doesNotMatch(JSON.stringify(await reader.readTimings({ kinds: ['db.query'] })), /private-fixture-credential/u);
  } finally {
    link.close();
    channel.close();
  }
});

test('a library recording upload records only outbound service metadata', async (t) => {
  const { diagnostics, reader, userData } = await localDiagnostics(t);
  const file = join(userData, 'recording');
  const content = 'synthetic recording';
  await writeFile(file, content);
  const fetch = diagnostics.observeFetch(async () =>
    Response.json({ results: { channels: [{}], utterances: [{ start: 1, end: 2, transcript: 'Hello' }] } }));
  const result = await transcribeRecording({ path: file, item: { id: 'item', mime: 'audio/x-m4a', size: Buffer.byteLength(content) },
    credential: 'private-fixture-credential', signal: new AbortController().signal, fetch });
  assert.equal(result.segments.length, 1);
  const summary = await reader.readTimings({ kinds: ['http.outbound'] });
  assert.ok(summary.rows.some(({ name, count }) => name.startsWith('POST ') && count === 1), JSON.stringify(summary));
  assert.doesNotMatch(JSON.stringify(summary), /private-fixture-credential|synthetic recording/u);
});

test('app database and chat history actions appear in the trace database timings', async (t) => {
  const { diagnostics, userData, reader } = await localDiagnostics(t);
  const { db } = openDesktopDatabase({ userData, name: 'app.db' }, { diagnostics });
  const chats = createChatDatabase({ userData, diagnostics });
  try {
    db.exec('CREATE TABLE fixture (content TEXT)');
    await diagnostics.dispatch('database.fixture', () => db.prepare('INSERT INTO fixture VALUES (?)').run('private fixture text'));
    await chats.eventLog;
    const before = await reader.readTimings({ kinds: ['db.query'] });
    const created = await diagnostics.dispatch('chat.create', () => chats.conversations.ensure({ id: 'fixture-chat' }));
    assert.ok(created && typeof created === 'object' && 'id' in created);
    assert.equal(created.id, 'fixture-chat');
    const after = await reader.readTimings({ kinds: ['db.query'] });
    const insertCount = (summary: typeof before) => summary.rows
      .filter((row) => row.name.includes('insert')).reduce((total, row) => total + row.count, 0);
    assert.ok(insertCount(before) > 0, JSON.stringify(before));
    assert.ok(insertCount(after) > insertCount(before), JSON.stringify(after));
    assert.doesNotMatch(JSON.stringify(after), /private fixture text/u);
  } finally {
    db.close();
    chats.db.close();
  }
});

test('the app run log feeds tool, token and reported cost totals into local observability', async (t) => {
  const { diagnostics, reader } = await localDiagnostics(t);
  const log = diagnostics.traceEvents(createInMemoryEventLog({}));
  const runId = 'usage-fixture';
  await log.append({ runId, event: 'start', data: { agentId: 'fixture' } });
  for (const data of [
    { type: 'tool_use', id: 'tool-1', name: 'fixture.read', input: {} },
    { type: 'tool_result', toolUseId: 'tool-1', content: 'private tool output' },
    { type: 'usage', usage: { input_tokens: 12, output_tokens: 5 }, costUsd: 0.002 },
  ]) await log.append({ runId, event: 'agent', data });
  await log.append({ runId, event: 'end', data: { status: 'succeeded' } });

  const { rows } = await reader.readAiRuns!({ agentId: 'fixture' });
  assert.equal(rows.length, 1);
  const [row] = rows;
  assert.equal(row!.runId, runId);
  assert.equal(row!.toolCalls, 1);
  assert.equal(row!.usage?.inputTokens, 12);
  assert.equal(row!.usage?.outputTokens, 5);
  assert.equal(row!.costUsd, 0.002);
  assert.doesNotMatch(JSON.stringify(rows), /private tool output/u);
});

test('the local trace keeps an app error for 59 days and expires it after 60 days', async (t) => {
  const day = 24 * 60 * 60 * 1_000;
  const now = Date.now();
  t.mock.timers.enable({ apis: ['Date'], now: now - 61 * day });
  const { diagnostics, userData, reader } = await localDiagnostics(t);
  const old = diagnostics.record({ operation: 'diagnostics.retention_fixture', error: new Error('Old fixture') });
  t.mock.timers.setTime(now - 59 * day);
  const recent = diagnostics.record({ operation: 'diagnostics.retention_fixture', error: new Error('Recent fixture') });
  assert.ok((await reader.readError!(old)).row);
  assert.ok((await reader.readError!(recent)).row);
  assert.equal(diagnostics.localObservability!.recording, true);
  await diagnostics.closeTraces();
  assert.equal(diagnostics.localObservability!.recording, false);

  t.mock.timers.setTime(now);
  const reopened = await createDiagnostics({ userData, version: 'test', role: 'site-server' });
  try {
    const trace = reopened.localObservability!.reader;
    assert.equal((await trace.readError!(old)).row, null);
    assert.equal((await trace.readError!(recent)).row?.message, 'Recent fixture');
  } finally {
    await reopened.closeTraces();
  }
});

test('a launch stores hardware and runtime facts locally without personal identifiers', async (t) => {
  const { diagnostics, reader, userData } = await localDiagnostics(t);
  const { launches } = await reader.readLaunches!();
  assert.equal(launches.length, 1);
  const launch = launches[0]!;
  assert.equal(launch.appVersion, 'test');
  assert.equal(launch.os, process.platform);
  assert.match(launch.osVersion, /^\d+(?:\.\d+)*$/u);
  assert.equal(launch.arch, process.arch);
  assert.ok(launch.cpuModel === null || launch.cpuModel.length > 0);
  assert.ok(launch.computerModel === null || launch.computerModel.length > 0);
  assert.equal(launch.memoryBytes, totalmem());
  assert.equal(launch.nodeVersion, process.versions.node);
  assert.equal(launch.electronVersion, process.versions.electron ?? null);
  assert.equal(launch.status, 'running');
  assert.deepEqual(await diagnostics.localObservability!.exportStatus(), []);

  const db = new DatabaseSync(join(userData, 'traces', 'Do%20It%20For%20Me.sqlite'), { readOnly: true });
  try {
    const row = db.prepare('SELECT * FROM launches WHERE launch_id = ?').get(launch.launchId);
    assert.ok(row);
    assert.ok(Object.keys(row).every((key) => !/host.?name|computer.?name|user.?name|serial/iu.test(key)));
    assert.ok(!Object.values(row).includes(hostname()));
    assert.ok(!Object.values(row).includes(userInfo().username));
  } finally { db.close(); }
});

test('the local observability routes filter launches and timings by build and architecture', async (t) => {
  const { diagnostics } = await localDiagnostics(t);
  assert.equal(await diagnostics.dispatch('trace.filters', () => 'ready'), 'ready');
  const origin = 'https://difm.local';
  const serve = createObservabilityRoutes(diagnostics, origin);
  const query = async (endpoint: string, version: string, arch: string) => {
    const url = new URL(observabilityPath + endpoint, origin);
    url.search = new URLSearchParams({ appVersion: version, arch, nameContains: 'trace.filters' }).toString();
    const response = await serve(new Request(url), () => true);
    assert.equal(response.status, 200);
    return response.json();
  };

  const matching = await query('/timings/launches', 'test', process.arch);
  assert.equal(matching.launches.length, 1);
  assert.equal(matching.launches[0].arch, process.arch);
  assert.equal(matching.launches[0].appVersion, 'test');
  const timings = await query('/timings', 'test', process.arch);
  assert.equal(timings.rows[0]?.name, 'trace.filters');
  for (const [version, arch] of [['other-build', process.arch], ['test', 'other-arch']] as const) {
    assert.deepEqual((await query('/timings/launches', version, arch)).launches, []);
    assert.deepEqual((await query('/timings', version, arch)).rows, []);
  }
});

test('both hosts count fixed local actions once through the Product usage route', async (t) => {
  for (const role of ['main', 'site-server'] as const) {
    const userData = await mkdtemp(join(tmpdir(), 'usage-'));
    const diagnostics = await createDiagnostics({ userData, version: 'test', role });
    t.after(async () => {
      await diagnostics.closeTraces();
      await rm(userData, { recursive: true, force: true });
    });
    const log = diagnostics.traceEvents(createInMemoryEventLog({}));
    await log.append({ runId: 'private-chat', event: 'start', data: { message: 'private text' } });
    diagnostics.localObservability!.recorder.record({ kind: 'page_paint', at: Date.now(), page: '/workspace',
      firstContentMs: 10, largestContentMs: null });
    for (const state of ['running', 'succeeded'] as const) {
      diagnostics.jobSignals!.record({ kind: 'job_run', at: Date.now(), name: 'private.task', jobId: 'private-id',
        state, queue: 'schedule', attempt: 1, maxAttempts: null, enqueuedAt: null, startedAt: Date.now(),
        endedAt: state === 'running' ? null : Date.now(), errorCode: null });
    }
    const origin = 'https://difm.local';
    const serve = createObservabilityRoutes(diagnostics, origin);
    const response = await serve(new Request(origin + observabilityPath + '/product-usage'), () => true);
    const result = await diagnostics.localObservability!.reader.readProductUsage!({});
    assert.deepEqual(await response.json(), result);
    assert.deepEqual(result.rows.map(({ name, count }) => [name, count]), [
      ['app_started', 1], ['chat_turn_started', 1], ['page_view', 1], ['scheduled_task_run', 1],
    ]);
    assert.doesNotMatch(JSON.stringify(result), /private/u);
  }
});

test('turning local analytics off preserves counts and stops new events', async (t) => {
  const { userData, diagnostics } = await localDiagnostics(t);
  await diagnostics.closeTraces();
  const paused = await createDiagnostics({ userData, version: 'test', role: 'main', localProductAnalytics: false });
  try {
    await paused.traceEvents(createInMemoryEventLog({})).append({ runId: 'private', event: 'start', data: {} });
    const { rows } = await paused.localObservability!.reader.readProductUsage!({});
    assert.deepEqual(rows.map(({ name, count }) => [name, count]), [['app_started', 1]]);
  } finally {
    await paused.closeTraces();
  }
});

test('the assistant reads the same filtered local usage with the existing access setting', async (t) => {
  const { diagnostics, reader } = await localDiagnostics(t);
  const registry = new CommandRegistry<CommandCaller>({ newId: () => 'fixture', now: Date.now,
    log: () => {}, approve: async () => false });
  let enabled = true;
  bindObservabilityTools(registry, diagnostics.localObservability!, () => enabled);
  const read = (appVersion: string) => registry.invoke('observability_read_product_usage', { appVersion, since: 0, limit: 1 },
    { scope: 'test', turn: 'fixture', actor: 'agent', origin: 'ai-run' });
  for (const appVersion of ['test', 'other']) {
    assert.deepEqual(await read(appVersion), await reader.readProductUsage!({ appVersion, since: 0, limit: 1 }));
  }
  enabled = false;
  await assert.rejects(read('test'), { code: 'ERROR_DETAILS_OFF' });
});

test('scheduled usage over budget cancels once and explains the AI run', async t => {
  const { diagnostics, reader } = await localDiagnostics(t);
  const log = diagnostics.traceEvents(createInMemoryEventLog({}));
  const runId = 'limited-run';
  const stopped: string[] = [];
  const controller = new AbortController();
  const reason = new Error('Token limit reached.');
  const { bindScheduledEngine } = await import('@difm/tasks/adapters');
  const lifecycle = {
    cancel: async (request: { reason: string }) => {
      stopped.push(request.reason);
      await log.append({ runId, event: 'end', data: { status: 'canceled' } });
    },
    waitForTerminal: async () => controller.signal.throwIfAborted(),
  };
  const engine = bindScheduledEngine({
    tokenLimit: diagnostics.tokenLimit, toolProfile: () => 'none',
    chat: async () => ({ isAgentInstalled: () => true, host: {
      startTurn: async () => {
        await log.append({ runId, event: 'start', data: { agentId: 'fixture' } });
        return { runId };
      }, lifecycle,
    } } as never),
    streamChatRun: async ({ observe }) => {
      observe({ kind: 'agent', payload: { type: 'usage', usage: { input_tokens: 12 } } } as never);
    },
  });
  await assert.rejects(engine({ engine: 'fixture', prompt: 'Draft', context: {
    signal: controller.signal, check: () => controller.signal.throwIfAborted(),
    reserve: () => { controller.abort(reason); throw reason; },
  } } as never), /Token limit/u);
  const { rows } = await reader.readAiRuns!({ agentId: 'fixture' });
  assert.deepEqual([stopped, rows[0]?.outcome, rows[0]?.errorCode], [[reason.message], 'cancelled', 'token_limit']);
});
