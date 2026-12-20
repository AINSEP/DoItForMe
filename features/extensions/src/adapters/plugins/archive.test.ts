import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { zipFolder } from '../../react/folder-package.ts';
import { bindAgentPackages } from './agent-packages.ts';
import { bindRegularPackages } from './regular-packages.ts';

const mib = 1024 * 1024;
const readZip = (bytes: Uint8Array) => bindAgentPackages({ userData: '/unused' }).files({ bytes, bundled: false });

function zip(...names: string[]) {
  return zipFolder(names.map((name) => ({ path: name, file: new Blob([name]) })), { maxBytes: mib });
}

async function zipWithUnixMode(name: string, mode: number) {
  const bytes = Buffer.from(await zip(name));
  const centralDirectory = bytes.readUInt32LE(bytes.length - 6);
  bytes.writeUInt16LE(0x0314, centralDirectory + 4);
  bytes.writeUInt16LE(mode, centralDirectory + 40);
  return bytes;
}

test('ZIP review returns exact file bytes and omits explicit directories', async () => {
  const bytes = await zip('plugin.json', 'skills/', 'skills/día/SKILL.md');
  assert.deepEqual(await readZip(bytes), new Map([
    ['plugin.json', Buffer.from('plugin.json')],
    ['skills/día/SKILL.md', Buffer.from('skills/día/SKILL.md')],
  ]));
});

for (const [name, mode] of [['link/', 0xa000], ['pipe', 0x1000], ['device', 0x2000]] as const) {
  test(`ZIP review classifies ${name} as a special Unix entry`, async () => {
    await assert.rejects(readZip(await zipWithUnixMode(name, mode)), {
      code: 'PLUGIN_PACKAGE_UNSAFE', message: 'ZIP links and special entries are not allowed.',
    });
  });
}

test('regular plugin preview uses the same special-entry policy', async () => {
  const packages = bindRegularPackages({ userData: '/unused' });
  await assert.rejects(packages.preview({ bytes: await zipWithUnixMode('link/', 0xa000) }), {
    code: 'PLUGIN_PACKAGE_UNSAFE', message: 'ZIP links and special entries are not allowed.',
  });
});

test('agent plugin installation still rejects special entries during the entry walk', async (context) => {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-plugin-archive-'));
  context.after(() => rm(userData, { recursive: true, force: true }));
  const packages = bindAgentPackages({ userData });
  await assert.rejects(packages.load({ bytes: await zipWithUnixMode('link/', 0xa000), bundled: false, previewOnly: true }),
    { message: 'ZIP links and special entries are unavailable.' });
});

test('ZIP review retains path alias, duplicate, and containment checks', async () => {
  await assert.rejects(readZip(await zip('Docs/a.txt', 'docs/b.txt')), { code: 'PLUGIN_PACKAGE_UNSAFE', message: 'ZIP has case-aliased paths.' });
  await assert.rejects(readZip(await zip('a.txt', 'a.txt')), { code: 'PLUGIN_PACKAGE_UNSAFE', message: 'ZIP has duplicate paths.' });
  await assert.rejects(readZip(await zip('docs/a:b.txt')), { code: 'PLUGIN_PACKAGE_UNSAFE', message: 'ZIP paths must stay inside the package.' });
});

test('ZIP review retains upload, entry and declared file limits', async () => {
  await assert.rejects(readZip(new Uint8Array(32 * mib + 1)), { code: 'PLUGIN_PACKAGE_TOO_LARGE' });
  await assert.rejects(readZip(await zip(...Array.from({ length: 4097 }, (_, index) => `file-${index}.txt`))),
    { code: 'PLUGIN_PACKAGE_TOO_LARGE', message: 'ZIP has too many entries.' });
  const bytes = await zipFolder([{ path: 'large.txt', file: new Blob([new Uint8Array(16 * mib + 1)]) }], { maxBytes: 32 * mib });
  await assert.rejects(readZip(bytes), { code: 'PLUGIN_PACKAGE_TOO_LARGE', message: 'ZIP exceeds the file or expanded size limit.' });
});

test('bundled package review still accepts the DIFM bundle format', async (context) => {
  const sourceDir = await mkdtemp(path.join(tmpdir(), 'difm-bundled-archive-'));
  context.after(() => rm(sourceDir, { recursive: true, force: true }));
  const manifest = '{"name":"synthetic","version":"1.0.0"}';
  await writeFile(path.join(sourceDir, 'plugin.json'), manifest);
  const packages = bindAgentPackages({ userData: sourceDir });
  const { bytes } = await packages.pack({ sourceDir });
  assert.deepEqual(await packages.files({ bytes, bundled: true }), new Map([['plugin.json', Buffer.from(manifest)]]));
});

test('regular plugin install accepts a verified package regardless of its tier', async (context) => {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-site-install-'));
  context.after(() => rm(userData, { recursive: true, force: true }));
  const entry = 'server/index.mjs';
  const source = "throw new Error('Installation must never execute this entry');";
  const manifest = {
    id: 'difm-tier-fixture', name: 'Tier Fixture', version: '1.0.0', sdkRange: '*', engine: 1, tier: 'tier-3',
    capabilities: [], hooks: [], fields: [], contentTypes: [],
    integrity: { [entry]: 'sha256-' + createHash('sha256').update(source).digest('hex') },
  };
  const bytes = await zipFolder([
    { path: 'jini.plugin.json', file: new Blob([JSON.stringify(manifest)]) },
    { path: entry, file: new Blob([source]) },
  ], { maxBytes: mib });
  const packages = bindRegularPackages({ userData });
  const preview = await packages.preview({ bytes });
  assert.equal(preview.id, manifest.id);
  await packages.install({ bytes, digest: preview.digest });
});
