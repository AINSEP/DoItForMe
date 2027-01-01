import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import { CommandRegistry, type Caller } from '@difm/commands';
import type { UpdateCheck } from '@difm/contracts/renderer-command';
import { updateCheckCommand } from './app-update-check.ts';

const releases = 'https://api.github.com/repos/AINSEP/DoItForMe/releases';
const release = (tag_name: string) => Response.json({ tag_name, draft: false, prerelease: false });

/** Answers each address from a list and records what was asked. */
function server(replies: Record<string, () => Response>) {
  const asked: { url: string; init?: RequestInit }[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = String(input);
    asked.push({ url, init });
    const reply = replies[url];
    if (!reply) throw new TypeError('offline');
    return reply();
  };
  return { fetch, asked };
}

async function check(replies: Record<string, () => Response>, appVersion = '1.2.3', allowReleaseCheck = true) {
  const { fetch, asked } = server(replies);
  const registry = new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => assert.fail('A read needs no approval.') });
  registry.register(updateCheckCommand({ fetch, appVersion, allowReleaseCheck }));
  const result = await registry.invoke('app.checkUpdates', {}, { actor: 'user', origin: 'renderer' } as Caller) as UpdateCheck;
  return { result, asked };
}

it('reports a newer stable release, asking only for the public release feed', async () => {
  const { result, asked } = await check({ [releases + '/latest']: () => release('v1.10.0') });
  assert.deepEqual(result, { status: 'available', installed: '1.2.3', latest: '1.10.0' });
  assert.deepEqual(asked.map(({ url, init }) => [url, init?.method, init?.redirect, init?.credentials]),
    [[releases + '/latest', 'GET', 'error', 'omit']]);
});

it('says the installed version is current when no newer release exists', async () => {
  for (const tag of ['v1.2.3', '1.0.9']) {
    const { result } = await check({ [releases + '/latest']: () => release(tag) });
    assert.equal(result.status, 'current', tag);
  }
});

it('tells no releases yet apart from a feed it cannot see', async () => {
  const missing = () => new Response(null, { status: 404 });
  const empty = await check({ [releases + '/latest']: missing, [releases]: () => Response.json([]) });
  assert.deepEqual(empty.result, { status: 'unpublished', installed: '1.2.3', latest: null });
  const hidden = await check({ [releases + '/latest']: missing, [releases]: missing });
  assert.equal(hidden.result.status, 'unavailable');
});

it('reports rate limits, failures and unreadable versions without guessing', async () => {
  const limited = await check({ [releases + '/latest']: () => new Response(null, { status: 429 }) });
  assert.equal(limited.result.status, 'limited');
  const offline = await check({});
  assert.equal(offline.result.status, 'unavailable');
  const odd = await check({ [releases + '/latest']: () => release('nightly') });
  assert.equal(odd.result.status, 'unavailable');
  const local = await check({ [releases + '/latest']: () => release('v9.0.0') }, '1.0.0-dev');
  assert.deepEqual([local.result.status, local.asked.length], ['unavailable', 0]);
});

it('never asks the feed in development even with a stable version', async () => {
  const { result, asked } = await check({ [releases + '/latest']: () => release('v9.0.0') }, '1.2.3', false);
  assert.deepEqual(result, { status: 'unavailable', installed: '1.2.3', latest: null });
  assert.deepEqual(asked, []);
});
