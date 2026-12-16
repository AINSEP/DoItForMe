import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { CommandCaller } from './commands/service.ts';
import { updateCheckCommand } from './app-update-check.ts';

const caller: CommandCaller = { actor: 'user', origin: 'renderer', scope: 'desktop', turn: 'update-check-test' };

function json(body: unknown) {
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
}

function respond(...replies: (Response | Error)[]): typeof globalThis.fetch {
  const queue = [...replies];
  return async () => {
    const reply = queue.shift();
    if (!reply) throw new Error('Unexpected fetch');
    if (reply instanceof Error) throw reply;
    return reply;
  };
}

async function check(fetch: typeof globalThis.fetch, appVersion = '1.2.3') {
  return (await updateCheckCommand({ fetch, appVersion }).prepare({}, caller).apply()).output;
}

it('reports a newer stable release as available', async () => {
  assert.deepEqual(await check(respond(json({ tag_name: 'v1.4.0' }))), { status: 'available', installed: '1.2.3', latest: '1.4.0' });
});

it('reports the same or an older stable release as current', async () => {
  assert.deepEqual(await check(respond(json({ tag_name: '1.2.3' }))), { status: 'current', installed: '1.2.3', latest: '1.2.3' });
  assert.deepEqual(await check(respond(json({ tag_name: 'v1.2.2' }))), { status: 'current', installed: '1.2.3', latest: '1.2.2' });
});

it('treats drafts, prereleases and malformed tags as unavailable', async () => {
  for (const release of [{ tag_name: 'v1.4.0', prerelease: true }, { tag_name: 'v1.4.0', draft: true }, { tag_name: 'nightly' }]) {
    assert.deepEqual(await check(respond(json(release))), { status: 'unavailable', installed: '1.2.3', latest: null });
  }
});

it('reports rate limits from the release endpoint', async () => {
  const expected = { status: 'limited', installed: '1.2.3', latest: null };
  assert.deepEqual(await check(respond(new Response('', { status: 429 }))), expected);
  assert.deepEqual(await check(respond(new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }))), expected);
  assert.deepEqual(await check(respond(new Response('', { status: 403, headers: { 'retry-after': '60' } }))), expected);
});

it('reports any other failed response as unavailable', async () => {
  assert.deepEqual(await check(respond(new Response('', { status: 500 }))), { status: 'unavailable', installed: '1.2.3', latest: null });
});

it('probes the release list when the latest release is missing', async () => {
  const notFound = () => new Response('', { status: 404 });
  assert.deepEqual(await check(respond(notFound(), json([]))), { status: 'unpublished', installed: '1.2.3', latest: null });
  assert.deepEqual(await check(respond(notFound(), json([{ tag_name: 'v1.0.0' }]))), { status: 'unavailable', installed: '1.2.3', latest: null });
  assert.deepEqual(await check(respond(notFound(), new Response('', { status: 500 }))), { status: 'unavailable', installed: '1.2.3', latest: null });
  assert.deepEqual(await check(respond(notFound(), new Response('', { status: 429 }))), { status: 'limited', installed: '1.2.3', latest: null });
});

it('reports network failures and invalid installed versions as unavailable', async () => {
  assert.deepEqual(await check(respond(new Error('offline'))), { status: 'unavailable', installed: '1.2.3', latest: null });
  const unreachable = (async () => { throw new Error('fetch should not run'); }) as typeof globalThis.fetch;
  assert.deepEqual(await check(unreachable, 'dev'), { status: 'unavailable', installed: 'dev', latest: null });
});
