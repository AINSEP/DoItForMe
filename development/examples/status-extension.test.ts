import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { maxPackageBytes } from '@difm/contracts';
import { bindMcpConnection } from '../../features/extensions/src/adapters/external-mcp-connection.ts';
import { bindAgentPackages, readAgentPackageServers } from '../../features/extensions/src/adapters/plugins/agent-packages.ts';
import { bindPackageInstall } from '../../features/extensions/src/adapters/plugins/package-install.ts';
import { createPluginRegistry } from '../../features/extensions/src/adapters/plugins/registry.ts';
import { bindRegularPackages } from '../../features/extensions/src/adapters/plugins/regular-packages.ts';
import { packageFolderFiles, zipFolder } from '../../features/extensions/src/react/folder-package.ts';

const example = path.join(import.meta.dirname, 'status-extension');

async function exampleArchive() {
  const entries = await readdir(example, { recursive: true, withFileTypes: true });
  const files = await Promise.all(entries.filter((entry) => entry.isFile()).map(async (entry) => {
    const absolute = path.join(entry.parentPath, entry.name);
    return { path: path.relative(path.dirname(example), absolute).split(path.sep).join('/'), file: new Blob([await readFile(absolute)]) };
  }));
  return zipFolder(packageFolderFiles(files), { maxBytes: maxPackageBytes });
}

test('the example passes the same reviewed upload as a selected plugin folder', async (t) => {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-extension-example-'));
  const db = new DatabaseSync(':memory:');
  t.after(async () => { db.close(); await rm(userData, { recursive: true, force: true }); });
  const agent = bindAgentPackages({ userData });
  const registry = createPluginRegistry({ db, trash: { initialize: () => {}, live: () => '1' } });
  const installer = bindPackageInstall({ agent, registry, regular: bindRegularPackages({ userData }), bundledDir: userData,
    exclusive: ({ work }) => work(), taskData: { data: () => [], trash: () => {}, publish: () => assert.fail('Preview must not publish') } });

  const bytes = await exampleArchive();
  const preview = await installer.preview({ family: 'agent', bytes });
  assert.equal(preview.id, 'example-status');
  assert.equal(preview.version, '1.0.0');
  const loaded = await agent.load({ bytes, bundled: false, previewOnly: true });
  assert.deepEqual(loaded.skills.map(({ name }) => name), ['read-example-status']);
  const files = await agent.files({ bytes, bundled: false });
  assert.deepEqual(readAgentPackageServers({ files, id: preview.id }).map(({ config }) => config), [
    { transport: 'stdio', label: 'example-status / status', command: 'node', args: ['./server.mjs'] },
  ]);
});

test('the example process advertises and answers one read-only tool', async (t) => {
  const open = bindMcpConnection({ appVersion: '1.0.0' });
  const session = await open({ id: 'example-status', config: { transport: 'stdio', label: 'Example status',
    command: process.execPath, args: [path.join(example, 'server.mjs')] } });
  t.after(() => session.close({}));
  const tools = await session.listTools();
  assert.deepEqual(tools.map(({ name, annotations }) => ({ name, readOnly: annotations?.readOnlyHint })),
    [{ name: 'read_status', readOnly: true }]);
  const status = await session.callTool({ name: 'read_status', arguments: {} });
  assert.equal(status.isError, false);
  assert.deepEqual(status.structuredContent, { status: 'ready' });
});
