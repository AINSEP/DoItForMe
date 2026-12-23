import assert from 'node:assert/strict';
import { createServer, type AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { bindTaskEventWebhook } from '@difm/tasks/adapters';
import { bindLoopbackWebhook } from './loopback-webhook.ts';

void test('task webhook accepts POST bytes within the cap and treats paused and unknown routes alike', async (t) => {
  const controller = new AbortController();
  let received = 0;
  const dispatch = bindTaskEventWebhook({
    findLink: (id) => id === 'live' || id === 'paused' ? { id, name: id, paused: id === 'paused',
      targetId: 'to-do', profile: 'github', fields: { title: 'title', fallbackTitle: 'Test' } } : undefined,
    receive: async ({ body }) => { received += body.length; return 'accepted'; },
    now: () => 0,
  });
  const listener = bindLoopbackWebhook({
    port: 0, active: () => true, dispatch, signal: controller.signal,
    report: (operation, error) => assert.fail(operation + ': ' + String(error)),
  });
  t.after(async () => { controller.abort(); listener.stop(); await listener.drain(); });
  for (let tries = 0; tries < 50 && !listener.origin(); tries++) await delay(5);
  const origin = listener.origin();
  assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:/);
  const post = (id: string, body: string) => fetch(origin + '/event-links/' + id, { method: 'POST', body });
  assert.equal((await post('unknown', '{}')).status, 404);
  assert.equal((await post('paused', '{}')).status, 404);
  assert.equal((await fetch(origin + '/event-links/live')).status, 405);
  assert.equal((await post('live', 'x'.repeat(32 * 1024 + 1))).status, 413);
  assert.equal((await post('live', '{}')).status, 202);
  assert.equal(received, 2);
});

void test('a port already in use is announced when it appears and again when it clears', async (t) => {
  const holder = createServer();
  await new Promise<void>((done) => { holder.listen(0, '127.0.0.1', done); });
  const controller = new AbortController();
  const seen: (string | null)[] = [];
  const listener = bindLoopbackWebhook({
    port: (holder.address() as AddressInfo).port, active: () => true, signal: controller.signal,
    dispatch: async () => ({ status: 202 }), report: () => {},
    problemChanged: () => { seen.push(listener.problem()); },
  });
  t.after(async () => { controller.abort(); listener.stop(); holder.close(); await listener.drain(); });
  const until = async (count: number) => {
    for (let tries = 0; tries < 200 && seen.length < count; tries++) { await delay(10); listener.sync(); }
  };
  await until(1);
  await delay(20);
  assert.equal(seen.length, 1);
  assert.match(seen[0] ?? '', /Could not open/);
  await new Promise<void>((done) => { holder.close(() => done()); });
  await until(2);
  assert.deepEqual(seen.slice(1), [null]);
});
