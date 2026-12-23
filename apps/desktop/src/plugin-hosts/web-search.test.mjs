// The desktop's web.search server around Jini's search, with a stand-in for both search providers and a made-up key.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

function fakeProviders() {
  globalThis.fetch = async (url, init) => {
    const { origin, searchParams } = new URL(url);
    const query = searchParams.get('q');
    if (query === 'offline') throw new TypeError('fetch failed');
    if (query === 'busy') return new Response('', { status: 429 });
    const rows = ['http://localhost/private', 'http://10.0.0.1/private', 'http://router.local/admin',
      `https://example.org/${init.redirect}?utm_source=x`, 'https://example.net/other'];
    if (origin === 'https://api.search.brave.com') {
      return Response.json({ type: 'search', web: { results: rows.map((target) => ({ url: target, title: init.headers['X-Subscription-Token'] })) } });
    }
    return new Response(rows.map((target) => `<a class="result__a" href="${target}">Row</a>`).join(''));
  };
}

async function server(t, key) {
  const preload = 'data:text/javascript,' + encodeURIComponent(`(${fakeProviders.toString()})()`);
  const child = spawn(process.execPath, ['--import', preload, fileURLToPath(new URL('./web-search.mjs', import.meta.url))], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...(key && { DIFM_PLUGIN_API_KEY: key }) } });
  t.after(async () => { const closed = once(child, 'close'); child.stdin.end(); await closed; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0;
  const request = async (method, params) => {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
    return JSON.parse((await lines.next()).value).result;
  };
  await request('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  return { request, search: (args) => request('tools/call', { name: 'web.search', arguments: args }) };
}

test('DuckDuckGo is the default, private addresses are dropped and tracking parameters stripped', async (t) => {
  const { request, search } = await server(t);
  const { tools } = await request('tools/list', {});
  assert.deepEqual(tools.map(({ name }) => name), ['web.search']);
  assert.deepEqual(Object.keys(tools[0].inputSchema.properties), ['query', 'provider', 'limit', 'allowDomains', 'denyDomains']);
  const { structuredContent } = await search({ query: 'jini' });
  assert.deepEqual(structuredContent.results.map(({ url }) => url), ['https://example.org/error', 'https://example.net/other']);
  const limited = await search({ query: 'jini', limit: 1, denyDomains: ['example.org'] });
  assert.deepEqual(limited.structuredContent.results.map(({ url }) => url), ['https://example.net/other']);
});

test('Brave uses the saved key from the environment and needs one', async (t) => {
  const keyed = await server(t, 'made-up-brave-key');
  const { structuredContent } = await keyed.search({ query: 'jini', provider: 'brave' });
  assert.equal(structuredContent.results[0].title, 'made-up-brave-key');
  const bare = await server(t);
  const refused = await bare.search({ query: 'jini', provider: 'brave' });
  assert.equal(refused.isError, true);
});

test('arguments outside the limits and provider failures come back as errors', async (t) => {
  const { search } = await server(t);
  const wrong = [{ query: '' }, { query: 'x'.repeat(401) }, { query: Array(76).fill('a').join(' ') }, { query: 'a', limit: 11 },
    { query: 'a', limit: 0 }, { query: 'a', provider: 'other' }, { query: 'a', connectionRef: 'x' },
    { query: 'a', allowDomains: ['https://example.org'] }, { query: 'a', denyDomains: Array(21).fill('example.org') },
    { query: 'offline' }, { query: 'busy' }];
  for (const args of wrong) assert.equal((await search(args)).isError, true, JSON.stringify(args).slice(0, 80));
  assert.equal((await search({ query: 'offline' })).content[0].text, 'Could not reach the search provider.');
  assert.equal((await search({ query: 'busy' })).content[0].text, 'Search provider returned HTTP 429.');
});
