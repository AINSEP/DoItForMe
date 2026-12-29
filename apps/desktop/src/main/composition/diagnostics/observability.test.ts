import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { createInMemoryEventLog } from '@jini-ai/daemon';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { createChatDatabase } from '../../chat-database.ts';
import { createDiagnostics } from './index.ts';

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
  await diagnostics.closeTraces();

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
