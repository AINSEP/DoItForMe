import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { agUiPath } from '../contracts/chat-ag-ui.ts';
import { observabilityPath, observabilitySelfTestPath } from '../contracts/observability.ts';
import { webBridge } from '../contracts/web-transport.ts';
import { createDiagnostics } from '../main/composition/diagnostics/index.ts';
import { createBrowserClients } from './browser-clients.ts';
import { createHttpServer } from './http-server.ts';
import { createIpcAdapter } from './ipc-adapter.ts';
import { createLocalAccess } from './local-access.ts';

async function fixture(context: TestContext, observability = false, outsidePageLoads = false) {
  const userData = mkdtempSync(join(tmpdir(), 'difm-access-'));
  const origin = new URL('http://localhost:4321');
  const local = createLocalAccess({ origin, outsidePageLoads });
  const clients = createBrowserClients({ url: origin.href });
  const diagnostics = await createDiagnostics({ userData, version: 'test', ...(observability ? { role: 'site-server' } : {}) });
  const server = createHttpServer({
    access: local.access, ready: Promise.resolve(true), diagnostics,
    clients, ipc: createIpcAdapter({ url: origin.href }), rpc: async () => assert.fail('Unexpected RPC'),
    chat: () => ({ open: () => assert.fail('Unexpected stream'), stop: async ({ owner }) => { assert.equal(owner, 'external'); } }),
    renderer: { document: async ({ res }) => { res.end(); }, assets: () => assert.fail('Unexpected asset'), close: async () => {}, hmr: undefined },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(async () => { clients.close(); server.close(); await diagnostics.closeTraces(); rmSync(userData, { recursive: true }); });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  let cookie: string | undefined;
  const send = (headers: Record<string, string | string[] | undefined> = {}, path = agUiPath + '/stop', method = 'POST', body: unknown = { runId: 'test' }) =>
    new Promise<number>((resolve, reject) => {
      const req = request({ hostname: '127.0.0.1', port: address.port, path, method,
        headers: Object.entries({ Host: origin.host, 'Content-Type': 'application/json', ...headers }).flatMap(([key, value]) => [value].flat().flatMap((item) => [key, item])) }, (res) => {
        cookie = res.headers['set-cookie']?.[0];
        res.resume();
        assert.equal(res.headers['cache-control'], headers.Upgrade ? undefined : 'no-store');
        assert.equal(res.headers['access-control-allow-origin'], undefined);
        assert.equal(res.headers['access-control-allow-private-network'], undefined);
        resolve(res.statusCode ?? 0);
      });
      req.once('error', reject);
      req.end(method === 'POST' ? JSON.stringify(body) : undefined);
    });
  return { local, origin, send, diagnostics, cookie: () => cookie };
}

test('loopback POST and WebSocket upgrades enforce browser boundaries before credentials', async (context) => {
  const { local, origin, send } = await fixture(context);
  const auth = { Authorization: 'Bearer ' + local.mcpToken };
  for (const mode of ['open', 'locked'] as const) {
    local.update(mode);
    assert.equal(await send({ ...auth, 'Content-Type': 'text/plain' }), 400);
    assert.equal(await send(), mode === 'open' ? 204 : 403);
    assert.equal(await send({ ...auth, 'X-Forwarded-Host': 'example.org' }), 204);
    assert.equal(await send({ ...auth, Host: 'example.org' }), 403);
    assert.equal(await send({ ...auth, Host: [origin.host, origin.host] }), 403);
    for (const headers of [{ Origin: 'https://example.org' }, { Origin: 'null' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
      assert.equal(await send({ ...auth, ...headers }), 403);
      assert.equal(await send({ ...auth, ...headers, Connection: 'Upgrade', Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==' }, webBridge.events, 'GET'), 403);
    }
  }
});

test('locked launches bootstrap the shell once without exposing a reusable URL', async (context) => {
  const { local, send, cookie } = await fixture(context);
  local.update('locked');
  const navigation = { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'none' };
  const path = '/' + new URL(local.launchUrl()).search;
  assert.equal(await send(navigation, '/', 'GET'), 403);
  assert.equal(await send({ 'Sec-Fetch-Site': 'same-origin' }, '/assets/app-Ha5hed42.js', 'GET'), 403);
  assert.equal(await send(navigation, path, 'GET'), 303);
  const issued = cookie();
  assert.ok(issued?.includes('HttpOnly; SameSite=Strict'));
  assert.equal(await send(navigation, path, 'GET'), 403);
  assert.equal(await send({ ...navigation, Cookie: issued?.split(';')[0] }, '/', 'GET'), 200);
});

test('observability refuses signed-out reads, writes and ingest, including in Open mode', async (context) => {
  const { local, origin, send, cookie } = await fixture(context, true);
  const routes = [[observabilityPath, 'GET'], [observabilityPath + '/errors', 'GET'],
    [observabilityPath + '/clear', 'POST'], [observabilitySelfTestPath, 'POST'], [observabilityPath + '/browser', 'POST']];
  for (const mode of ['open', 'locked'] as const) {
    local.update(mode);
    for (const [path, method] of routes) assert.equal(await send({ Origin: origin.origin }, path, method, {}), 403);
  }
  const navigation = { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'none' };
  assert.equal(await send(navigation, '/' + new URL(local.launchUrl()).search, 'GET'), 303);
  const signedIn = { Cookie: cookie()?.split(';')[0] };
  assert.equal(await send(signedIn, observabilityPath, 'GET'), 200);
  assert.equal(await send(signedIn, observabilityPath + '/errors', 'GET'), 200);
  assert.equal(await send(signedIn, observabilitySelfTestPath, 'POST', {}), 403);
  assert.equal(await send({ ...signedIn, Origin: origin.origin }, observabilitySelfTestPath, 'POST', {}), 200);
});

const outsideLoad = { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'cross-site' };

test('a page load started by another site is refused unless the launcher opts in', async (context) => {
  const { send } = await fixture(context);
  assert.equal(await send(outsideLoad, '/', 'GET'), 403);
});

test('opting in admits only the page, never an asset, a bridge route, an upgrade or a locked host', async (context) => {
  const { local, send } = await fixture(context, false, true);
  const auth = { Authorization: 'Bearer ' + local.mcpToken };
  assert.equal(await send(outsideLoad, '/', 'GET'), 200);
  assert.equal(await send(outsideLoad, '/index.html', 'GET'), 200);
  assert.equal(await send(outsideLoad, '/?launch=anything', 'GET'), 403);
  assert.equal(await send({ ...outsideLoad, 'Sec-Fetch-Site': 'same-site' }, '/', 'GET'), 200);
  assert.equal(await send({ ...outsideLoad, 'X-Forwarded-Host': 'example.org' }, '/', 'GET'), 403);
  assert.equal(await send(outsideLoad, observabilityPath, 'GET'), 403);
  assert.equal(await send(outsideLoad, '/assets/app.js', 'GET'), 403);
  assert.equal(await send(outsideLoad, webBridge.connection, 'GET'), 403);
  assert.equal(await send({ ...outsideLoad, 'Sec-Fetch-Dest': 'iframe' }, '/', 'GET'), 403);
  assert.equal(await send({ ...outsideLoad, Origin: 'https://example.org' }, '/', 'GET'), 403);
  assert.equal(await send({ ...outsideLoad, Host: 'example.org' }, '/', 'GET'), 403);
  assert.equal(await send({ ...auth, 'Sec-Fetch-Site': 'cross-site' }), 403);
  assert.equal(await send({ ...auth, 'Sec-Fetch-Site': 'cross-site', Connection: 'Upgrade', Upgrade: 'websocket',
    'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==' }, webBridge.events, 'GET'), 403);
  local.update('locked');
  assert.equal(await send(outsideLoad, '/', 'GET'), 403);
  assert.equal(await send({ ...outsideLoad, ...auth }, '/', 'GET'), 403);
});

test('a real workspace document request is visible in server request timings', async (context) => {
  const { local, send, cookie, diagnostics } = await fixture(context, true);
  local.update('locked');
  const navigation = { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'none' };
  assert.equal(await send(navigation, '/' + new URL(local.launchUrl()).search, 'GET'), 303);
  assert.equal(await send({ ...navigation, Cookie: cookie()?.split(';')[0] }, '/', 'GET'), 200);
  const report = await diagnostics.localObservability!.reader.readTimings({ kinds: ['http.request'] });
  assert.ok(report.rows.some(({ name, failed }) => name.includes('http.renderer.document') && failed === 0), JSON.stringify(report));
});
