import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { seedBundledAgentCatalog } from './bundled-catalog.ts';

async function seed(t: import('node:test').TestContext, catalog: unknown) {
  const bundledDir = await mkdtemp(join(tmpdir(), 'difm-bundled-catalog-'));
  t.after(() => rm(bundledDir, { recursive: true, force: true }));
  await writeFile(join(bundledDir, 'catalog.json'), JSON.stringify(catalog));

  const prepared = new Set<string>();
  const published: { id: string; enabledOnInstall?: boolean }[] = [];
  const warnings: unknown[] = [];
  const agent = {
    pack: async ({ sourceDir }: { sourceDir: string }) => {
      const id = basename(sourceDir);
      return { bytes: Buffer.from(id), sha256: id };
    },
    load: async ({ bytes, previewOnly }: { bytes: Buffer; previewOnly: boolean }) => {
      const id = bytes.toString();
      if (previewOnly) prepared.add(id);
      else assert.deepEqual([...prepared], Object.keys(catalog as object));
      return { pluginId: id, version: '1.0.0', packageRoot: join(bundledDir, id), files: [], skills: [] };
    },
    files: async () => new Map(),
  };
  const ports = {
    agent,
    registry: { get: () => undefined, reserved: () => false },
    taskData: { publish: ({ record, enabledOnInstall }: { record: { id: string }; enabledOnInstall?: boolean }) => published.push({ id: record.id, enabledOnInstall }) },
    bundledDir,
    resolveUpstream: (id: string) => join(bundledDir, id),
    warn: ({ error }: { error: unknown }) => warnings.push(error),
  } as unknown as Parameters<typeof seedBundledAgentCatalog>[0];

  await seedBundledAgentCatalog(ports);

  assert.deepEqual(warnings, []);
  return published;
}

test('prepares independent bundled plugins together and publishes in catalog order', async (t) => {
  const published = await seed(t, { first: 'First', second: 'Second' });
  assert.deepEqual(published.map(({ id }) => id), ['first', 'second']);
});

test('bundled catalog accepts new optional fields', async (t) => {
  const published = await seed(t, { first: { name: 'First', purpose: 'Fixture', metadata: { version: 1 } } });
  assert.deepEqual(published.map(({ id }) => id), ['first']);
});

test('both bundled catalog entry forms default to enabled', async (t) => {
  const published = await seed(t, { first: 'First', second: { name: 'Second' } });
  assert.deepEqual(published, [{ id: 'first', enabledOnInstall: true }, { id: 'second', enabledOnInstall: true }]);
});

test('the bundled Jev entry installs enabled', async (t) => {
  const catalog = JSON.parse(await readFile(new URL('../../../../../plugins/agent/catalog.json', import.meta.url), 'utf8'));
  const published = await seed(t, { jev: catalog.jev });
  assert.deepEqual(published, [{ id: 'jev', enabledOnInstall: true }]);
});
