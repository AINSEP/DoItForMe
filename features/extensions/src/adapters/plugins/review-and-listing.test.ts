import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readBundledStdio } from './bundled-stdio.ts';
import { readPackageFile } from './package-file.ts';
import { hashUiFiles, readPluginContributions } from './contributions.ts';
import { createPluginRegistry } from './registry.ts';
import { reviewFiles } from './package-install.ts';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { bindPluginSearch, latestVersion } from './search-index.ts';

test('review files put plugin.json first and never inline binary or oversized files', () => {
  const files = reviewFiles(new Map([
    ['src/b.js', Buffer.from('b()')],
    ['icon.png', Buffer.from([0x89, 0x50, 0x00, 0x47])],
    ['plugin.json', Buffer.from('{"id":"x"}')],
    ['big.txt', Buffer.alloc(300 * 1024, 'a')],
  ]));
  assert.deepEqual(files, [
    { relativePath: 'plugin.json', content: '{"id":"x"}' },
    { relativePath: 'big.txt', content: null, unavailableReason: 'Too large to preview' },
    { relativePath: 'icon.png', content: null, unavailableReason: 'Binary file' },
    { relativePath: 'src/b.js', content: 'b()' },
  ]);
});

test('distinct catalog IDs with the same display name remain discoverable', (t) => {
  const bundledDir = mkdtempSync(path.join(tmpdir(), 'difm-catalog-names-'));
  t.after(() => rmSync(bundledDir, { recursive: true, force: true }));
  using db = new DatabaseSync(':memory:');
  const registry = createPluginRegistry({ db, trash: { initialize: () => {}, live: () => '1' } });
  const catalog = bindPluginSearch({ db, registry, bundledDir });
  for (const id of ['fixture-a', 'fixture-b']) {
    mkdirSync(path.join(bundledDir, id));
    writeFileSync(path.join(bundledDir, id, 'plugin.json'), JSON.stringify({
      name: id, version: '1.0.0', description: 'Zebrafixture',
      extensions: { difm: { displayName: 'Same title' } },
    }));
  }
  assert.deepEqual(catalog.search({ query: 'Zebrafixture' }).map(({ id }) => id), ['fixture-a', 'fixture-b']);
  registry.publish({
    id: 'fixture-a', name: 'Same title', version: '1.0.0', family: 'agent',
    root: path.join(bundledDir, 'fixture-a'), description: 'Zebrafixture', files: [], skills: [], mcpServers: [],
  });
  assert.ok(catalog.describe({ id: 'fixture-b' }));
});

test('plugin UI manifests ignore optional fields and keep integrity fields', () => {
  const sha256 = 'a'.repeat(64);
  const manifest = { extensions: { difm: { ui: { version: 1, purpose: 'Fixture', widgets: [{
    id: 'sample', version: '1.0.0', title: 'Example', description: 'Example widget',
    tags: [], runtime: { kind: 'sandbox', entry: 'index.html', sha256, metadata: { description: 'Fixture' } },
    propsSchema: { type: 'object' }, bindingSlots: {}, events: {}, contexts: ['page'],
    metadata: { owner: 'Fixture' },
  }] } } } };
  const ui = readPluginContributions({ files: new Map([['plugin.json', Buffer.from(JSON.stringify(manifest))]]) })?.ui;
  assert.ok(ui);
  assert.equal(Object.hasOwn(ui, 'purpose'), false);
  assert.deepEqual(ui.widgets[0]?.runtime, { kind: 'sandbox', entry: 'index.html', sha256 });
});

test('plugin feature declarations ignore unknown manifest metadata', () => {
  const computerUse = { adapter: 'adapter.mjs', mcp: 'server.mjs' };
  const plugin = { extensions: { difm: { computerUse: { ...computerUse, purpose: 'Fixture' } } } };
  const result = readPluginContributions({ files: new Map([['plugin.json', Buffer.from(JSON.stringify(plugin))]]) });
  assert.deepEqual(result?.computerUse, computerUse);
});

test('managed stdio accepts extra metadata and still binds the declared script', () => {
  const connectCard = { title: 'Connect', description: 'Connect to the fixture' };
  const oauth = {
    authorizationEndpoint: 'https://example.test/authorize', tokenEndpoint: 'https://example.test/token',
    scopes: ['read'], clientSecretLabel: 'Fixture', purpose: 'Fixture',
  };
  const manifest = { extensions: { difm: { managedStdio: { server: {
    oauth, connectCard: { ...connectCard, purpose: 'Fixture' }, externalRiskTools: [], metadata: { version: 1 },
  } } } } };
  const server = readBundledStdio({
    name: 'server', id: 'fixture', config: { type: 'stdio', command: 'node', args: ['./server.mjs'] },
    manifest, files: new Map([['server.mjs', Buffer.from('')]]), directory: '/fixture',
  });
  assert.deepEqual(server?.connectCard, connectCard);
  assert.deepEqual(server?.config, { transport: 'stdio', label: 'fixture', command: process.execPath, args: ['/fixture/server.mjs'] });
  assert.equal(Object.hasOwn(server?.managedStdio?.oauth ?? {}, 'purpose'), false);
});

test('an installed plugin reports the shipped version only when it differs', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'difm-latest-'));
  try {
    writeFileSync(path.join(root, 'plugin.json'), JSON.stringify({ name: 'Tool', version: '1.2.0' }));
    const source = { root };
    assert.deepEqual(latestVersion({ record: { root: '/installed/tool' }, source, version: '1.0.0' }), { latestVersion: '1.2.0' });
    assert.deepEqual(latestVersion({ record: { root: '/installed/tool' }, source, version: '1.2.0' }), {});
    assert.deepEqual(latestVersion({ source, version: '1.0.0' }), {}, 'not installed: no update to offer');
    assert.deepEqual(latestVersion({ record: { root }, source, version: '1.0.0' }), {}, 'installed in place');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a package resource larger than 256 KiB can be hashed', () => {
  const sha256 = 'a'.repeat(64);
  const bytes = Buffer.alloc(257 * 1024, 'x');
  const files = new Map([
    ['plugin.json', Buffer.from(JSON.stringify({ extensions: { difm: { ui: { version: 1, widgets: [{
      id: 'sample', version: '1.0.0', title: 'Sample', description: 'Sample widget', tags: [],
      runtime: { kind: 'sandbox', entry: 'index.html', sha256 },
      propsSchema: { type: 'object' }, bindingSlots: {}, events: {}, contexts: ['page'],
    }] } } } }))],
    ['index.html', bytes],
  ]);
  const ui = readPluginContributions({ files })?.ui;
  assert.match(hashUiFiles(files, ui)?.['index.html'] ?? '', /^[a-f0-9]{64}$/u);
});

test('a package file larger than 256 KiB can be read', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'difm-package-file-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = 'large.txt';
  const content = 'x'.repeat(257 * 1024);
  writeFileSync(path.join(root, file), content);
  const record = {
    id: 'fixture', name: 'Fixture', version: '1.0.0', family: 'agent' as const,
    root, description: '', files: [file], skills: [], mcpServers: [], enabled: true,
  };
  assert.equal(await readPackageFile({ record, file }), content);
});
