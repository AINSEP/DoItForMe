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
