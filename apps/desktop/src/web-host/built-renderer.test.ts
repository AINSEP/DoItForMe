import { createDiagnostics } from '../main/composition/diagnostics/index.ts';
import { createLocalAccess } from './local-access.ts';
import { createHttpServer } from './http-server.ts';
import { createBrowserClients } from './browser-clients.ts';
import { createIpcAdapter } from './ipc-adapter.ts';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer, request, type IncomingHttpHeaders } from 'node:http';
import { registerHooks } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { webBridge } from '../contracts/web-transport.ts';

// The built pages must be served without Vite ever being loaded into the app process.
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === 'vite') throw new Error('Vite was loaded');
  return nextResolve(specifier, context);
} });
const { createWebRenderer } = await import('./create-renderer.ts');

const builtPage = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src &#39;self&#39;; frame-src &#39;self&#39; https: difm-widget: difm-mcp-ui:; script-src &#39;self&#39;"></head><body></body></html>`;

async function builtApp(t: TestContext) {
  const appRoot = await mkdtemp(path.join(tmpdir(), 'difm-built-'));
  t.after(() => rm(appRoot, { recursive: true, force: true }));
  const folder = path.join(appRoot, 'dist', 'renderer');
  await mkdir(path.join(folder, 'assets'), { recursive: true });
  await mkdir(path.join(folder, '.vite', 'gzip', 'assets'), { recursive: true });
  await writeFile(path.join(folder, '.vite', 'manifest.json'), JSON.stringify({
    'index.html': { file: 'assets/app-Ha5hed42.js', css: ['assets/app-S7yled42.css'], assets: ['assets/face-F0nted42.woff2'] },
    'help.html': { file: 'assets/help-HtMled42.html' },
  }));
  await writeFile(path.join(appRoot, 'dist', 'secret.txt'), 'outside');
  await writeFile(path.join(folder, 'index.html'), builtPage);
  const files = { 'app.js': 'text/javascript; charset=utf-8', 'app.css': 'text/css; charset=utf-8', 'face.woff2': 'font/woff2', 'mark.svg': 'image/svg+xml' };
  const builtFiles = ['app-Ha5hed42.js', 'app-S7yled42.css', 'face-F0nted42.woff2', 'photo-P1ctur3s.png', 'help-HtMled42.html', 'other-Ha5hed42.js'];
  for (const name of [...Object.keys(files), ...builtFiles]) await writeFile(path.join(folder, 'assets', name), 'inside ' + name);
  for (const name of builtFiles) await writeFile(path.join(folder, '.vite', 'gzip', 'assets', name + '.gz'), gzipSync('inside ' + name));
  await symlink(path.join(appRoot, 'dist', 'secret.txt'), path.join(folder, 'assets', 'link.txt'));
  await symlink(path.join(appRoot, 'dist'), path.join(folder, 'assets', 'linked-folder'));
  await symlink(path.join(folder, 'index.html'), path.join(folder, 'assets', 'page.html'));
  await symlink(path.join(folder, 'assets', 'app-Ha5hed42.js'), path.join(folder, 'assets', 'alias.js'));
  return { appRoot, files };
}

async function host(t: TestContext) {
  const { appRoot, files } = await builtApp(t);
  const renderer = await createWebRenderer({ appRoot, userData: appRoot, port: '4321' });
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    void (req.url === '/' ? renderer.document({ req, res }) : renderer.assets(req, res));
  }).listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  // http.request sends the path as written; fetch would normalize `..` away.
  const get = async (target: string, acceptEncoding?: string) => {
    const headers = acceptEncoding === undefined ? undefined : { 'Accept-Encoding': acceptEncoding };
    const [res] = await once(request({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path: target, headers }).end(), 'response');
    const bytes = Buffer.concat(await res.toArray());
    return { status: res.statusCode as number, headers: res.headers as IncomingHttpHeaders, body: bytes.toString(), bytes };
  };
  return { get, files, renderer };
}

test('the built page carries the token tag, the policy and the sandbox frame source', async (t) => {
  const { get, renderer } = await host(t);
  const page = await get('/');
  assert.equal(page.headers['cache-control'], 'no-store');
  assert.equal(page.headers['content-type'], 'text/html; charset=utf-8');
  assert.equal(page.headers['content-security-policy'], "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'self'");
  assert.match(page.body, new RegExp(`<meta name="${webBridge.token}" content="">\\s*</head>`, 'u'));
  assert.match(page.body, /difm-mcp-ui: http:\/\/127\.0\.0\.1:4321;/u);
  assert.equal(renderer.hmr, undefined);
});

test('built assets are served with their content types and missing ones are 404', async (t) => {
  const { get, files } = await host(t);
  for (const [name, type] of Object.entries(files)) {
    const found = await get(`/assets/${name}?v=1`);
    assert.deepEqual([found.status, found.headers['content-type'], found.body], [200, type, 'inside ' + name]);
    assert.equal(found.headers['cache-control'], 'no-store');
  }
  for (const target of ['/assets/missing.js', '/assets', '/assets/app.js/x', '/%', '/%00', '/' + 'a'.repeat(5000)]) {
    assert.equal((await get(target)).status, 404, target);
  }
});

test('only manifest-listed hashed assets get an immutable private cache', async (t) => {
  const { get } = await host(t);
  for (const name of ['app-Ha5hed42.js', 'app-S7yled42.css', 'face-F0nted42.woff2']) {
    const asset = await get('/assets/' + name + '?v=1');
    assert.equal(asset.status, 200);
    assert.equal(asset.headers['cache-control'], 'private, max-age=31536000, immutable');
  }
  for (const name of ['alias.js', 'other-Ha5hed42.js', 'help-HtMled42.html']) {
    const asset = await get('/assets/' + name);
    assert.equal(asset.status, 200);
    assert.equal(asset.headers['cache-control'], 'no-store');
  }
});

test('built text files negotiate gzip and vary on accept-encoding', async (t) => {
  const { get } = await host(t);
  for (const name of ['app-Ha5hed42.js', 'app-S7yled42.css', 'help-HtMled42.html']) {
    const url = '/assets/' + name;
    const plain = await get(url);
    const zipped = await get(url, 'br, gzip');
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.equal(zipped.headers['content-encoding'], 'gzip');
    assert.equal(plain.headers.vary, 'Accept-Encoding');
    assert.equal(zipped.headers.vary, 'Accept-Encoding');
    assert.equal(zipped.headers['cache-control'], plain.headers['cache-control']);
    assert.equal(plain.body, 'inside ' + name);
    assert.deepEqual(gunzipSync(zipped.bytes), plain.bytes);
  }
  const declined = await get('/assets/app-Ha5hed42.js', 'gzip;q=0');
  assert.equal(declined.headers['content-encoding'], undefined);
  assert.equal(declined.body, 'inside app-Ha5hed42.js');
});

test('already compressed media keeps its original representation', async (t) => {
  const { get } = await host(t);
  for (const name of ['face-F0nted42.woff2', 'photo-P1ctur3s.png']) {
    const url = '/assets/' + name;
    const plain = await get(url);
    const acceptsGzip = await get(url, 'gzip');
    assert.equal(acceptsGzip.status, 200);
    assert.equal(acceptsGzip.headers['content-encoding'], undefined);
    assert.equal(acceptsGzip.headers.vary, undefined);
    assert.deepEqual(acceptsGzip.bytes, plain.bytes);
  }
});

test('nothing outside the built folder and no raw page is served', async (t) => {
  const { get } = await host(t);
  const refused = ['/..%2fsecret.txt', '/assets/..%2f..%2fsecret.txt', '/../secret.txt', '/%2e%2e/secret.txt',
    '/assets/link.txt', '/assets/linked-folder/secret.txt', '/index%2ehtml', '/./index.html', '//index.html', '/assets/page.html', '/.vite/manifest.json', '/.vite/gzip/assets/app-Ha5hed42.js.gz'];
  for (const target of refused) {
    const answer = await get(target);
    assert.equal(answer.status, 404, target);
    assert.equal(answer.body, '', target);
    assert.equal(answer.headers['cache-control'], 'no-store', target);
  }
});

test('a missing build is a clear error', async (t) => {
  const appRoot = await mkdtemp(path.join(tmpdir(), 'difm-unbuilt-'));
  t.after(() => rm(appRoot, { recursive: true, force: true }));
  const logged = t.mock.method(console, 'error', () => {});
  await assert.rejects(createWebRenderer({ appRoot, userData: appRoot, port: '4321' }), /built pages are missing.*build:web/u);
  assert.equal(logged.mock.callCount(), 1);
});

test('only live reload loads Vite', async (t) => {
  const { appRoot } = await builtApp(t);
  await assert.rejects(createWebRenderer({ appRoot, userData: appRoot, port: '4321', liveReload: true }), /Vite was loaded/u);
});

test('a missing built asset keeps its HTTP status and records one failed asset operation', async t => {
  const { appRoot } = await builtApp(t);
  const renderer = await createWebRenderer({ appRoot, userData: appRoot, port: '4321' });
  const diagnostics = await createDiagnostics({ userData: appRoot, version: 'test', role: 'site-server' });
  const origin = new URL('http://localhost:4321');
  const { access } = createLocalAccess({ origin });
  const clients = createBrowserClients({ url: origin.href });
  const dispatch = t.mock.method(diagnostics, 'dispatch');
  const server = createHttpServer({ access, renderer, diagnostics, clients, ready: Promise.resolve(true),
    ipc: createIpcAdapter({ url: origin.href }), rpc: async () => assert.fail() });
  t.after(async () => { clients.close(); server.close(); await renderer.close(); await diagnostics.closeTraces(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as AddressInfo).port;
  for (const [file, status] of [['missing.js?private-fixture-value', 404], ['app.js', 200]] as const) {
    const [res] = await once(request({ host: '127.0.0.1', port, path: '/assets/' + file,
      headers: { Host: origin.host, 'Sec-Fetch-Site': 'same-origin' } }).end(), 'response');
    await res.toArray();
    assert.equal(res.statusCode, status);
  }
  // The client can drain a response before the server finishes recording the operation.
  const requests = dispatch.mock.calls.filter(call => call.arguments[0] === 'http.renderer.asset');
  const outcomes = await Promise.allSettled(requests.map(call => call.result));
  assert.deepEqual(outcomes.map(result => result.status), ['rejected', 'fulfilled']);
  const { reader } = diagnostics.localObservability!;
  const { rows } = await reader.readTimings({ kinds: ['operation'] });
  const asset = rows.find(row => row.name === 'http.renderer.asset');
  assert.deepEqual([asset?.count, asset?.failed], [2, 1]);
  const groups = await reader.readErrorGroups!({});
  assert.equal(groups.rows.length, 1);
  const errors = await reader.readErrorOccurrences!({ groupId: groups.rows[0]!.groupId });
  assert.equal(errors.rows.length, 1);
  assert.ok(errors.rows[0]?.traceId);
  assert.match(errors.rows[0]?.message ?? '', /404/u);
  assert.doesNotMatch(JSON.stringify(errors), /private-fixture-value/u);
});
