import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { seedBundledAgentCatalog } from './bundled-catalog.ts';

test('prepares independent bundled plugins together and publishes in catalog order', async (t) => {
  const bundledDir = await mkdtemp(join(tmpdir(), 'difm-bundled-catalog-'));
  t.after(() => rm(bundledDir, { recursive: true, force: true }));
  await writeFile(join(bundledDir, 'catalog.json'), JSON.stringify({ first: 'First', second: 'Second' }));

  const prepared = new Set<string>();
  const published: string[] = [];
  const warnings: unknown[] = [];
  const agent = {
    pack: async ({ sourceDir }: { sourceDir: string }) => {
      const id = basename(sourceDir);
      return { bytes: Buffer.from(id), sha256: id };
    },
    load: async ({ bytes, previewOnly }: { bytes: Buffer; previewOnly: boolean }) => {
      const id = bytes.toString();
      if (previewOnly) prepared.add(id);
      else assert.deepEqual([...prepared], ['first', 'second']);
      return { pluginId: id, version: '1.0.0', packageRoot: join(bundledDir, id), files: [], skills: [] };
    },
    files: async () => new Map(),
  };
  const ports = {
    agent,
    registry: { get: () => undefined, reserved: () => false },
    taskData: { publish: ({ record }: { record: { id: string } }) => published.push(record.id) },
    bundledDir,
    resolveUpstream: (id: string) => join(bundledDir, id),
    warn: ({ error }: { error: unknown }) => warnings.push(error),
  } as unknown as Parameters<typeof seedBundledAgentCatalog>[0];

  await seedBundledAgentCatalog(ports);

  assert.deepEqual(warnings, []);
  assert.deepEqual(published, ['first', 'second']);
});
