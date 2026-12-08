import assert from 'node:assert/strict';
import type { VaultCredentialFixture } from './types.ts';
export type { VaultCredentialFixture } from './types.ts';
export { sqliteVaultFixture } from './sqlite.ts';
import type { ApiKeyRow, VaultLoginGrants, VaultPluginStatus } from '@difm/contracts';

type Plugin = { id: string };
type PluginRows = ReadonlyMap<string, readonly ApiKeyRow[]>;

/** A fake scoped status catalog. It has no storage or credential access. */
export function memoryVaultPluginStatus(rows: PluginRows, saved: readonly string[] = []): VaultPluginStatus<Plugin> {
  return async (plugins) => ({
    rows: structuredClone(plugins.flatMap(({ id }) => rows.get(id) ?? [])),
    savedKeyIds: new Set(saved),
  });
}

export function memoryVaultLoginGrants(): VaultLoginGrants {
  const allowed = new Set<string>();
  return {
    allowed: () => [...allowed].sort(), permits: (origin) => allowed.has(origin),
    permit: (origin) => { allowed.add(origin); }, revoke: (origin) => { allowed.delete(origin); },
  };
}

/** Revision-aware double for a single caller's fixture scope. Never use for real credentials. */
export function memoryVaultCredentialFixture(): VaultCredentialFixture {
  const rows = new Map<string, { revision: number; value: string }>();
  let counter = 0;
  const current = ({ id, expectedRevision }: { id: string; expectedRevision?: number }) => {
    const row = rows.get(id);
    if (row && (expectedRevision === undefined || row.revision === expectedRevision)) return row;
  };
  return {
    use: { resolve: async (reference) => current(reference)?.value },
    create: async ({ value }) => {
      const id = 'fixture-' + ++counter;
      rows.set(id, { value, revision: 1 });
      return id;
    },
    rotate: async ({ value, ...reference }) => {
      const row = current(reference);
      if (!row) throw new Error('Fixture revision is stale.');
      rows.set(reference.id, { value, revision: row.revision + 1 });
    },
    delete: async (reference) => {
      if (rows.has(reference.id) && !current(reference)) throw new Error('Fixture revision is stale.');
      return rows.delete(reference.id);
    },
    close: () => rows.clear(),
  };
}

/** The same checks take an in-memory double or a disposable SQLite vault wrapped in this factory. */
export async function runVaultCredentialUseContractTests(factory: () => VaultCredentialFixture | Promise<VaultCredentialFixture>) {
  const { use, create, rotate, delete: remove, close } = await factory();
  try {
    const id = await create({ label: 'Fixture credential', value: 'only-for-fixture-first' });
    assert.equal(await use.resolve({ id, expectedRevision: 1 }), 'only-for-fixture-first');
    await rotate({ id, expectedRevision: 1, value: 'only-for-fixture-second' });
    assert.equal(await use.resolve({ id, expectedRevision: 1 }), undefined);
    assert.equal(await use.resolve({ id, expectedRevision: 2 }), 'only-for-fixture-second');
    await assert.rejects(rotate({ id, expectedRevision: 1, value: 'only-for-fixture-stale' }));
    assert.equal(await remove({ id, expectedRevision: 2 }), true);
    assert.equal(await use.resolve({ id }), undefined);
  } finally { await close(); }
}

export async function runVaultLoginGrantsContractTests(factory: () => {
  grants: VaultLoginGrants; close(): void | Promise<void>;
} | Promise<{ grants: VaultLoginGrants; close(): void | Promise<void> }>) {
  const { grants, close } = await factory();
  try {
    const site = 'https://fixture.invalid';
    const other = 'https://sub.fixture.invalid';
    assert.deepEqual(grants.allowed(), []);
    grants.permit(other);
    grants.permit(site);
    grants.permit(site);
    assert.deepEqual(grants.allowed(), [site, other]);
    assert.equal(grants.permits(site + ':444'), false);
    grants.revoke(site);
    assert.equal(grants.permits(site), false);
    assert.equal(grants.permits(other), true);
  } finally { await close(); }
}

export async function runVaultPluginStatusContractTests(factory: (rows: PluginRows) => VaultPluginStatus<Plugin>) {
  const row: ApiKeyRow = { id: 'fixture-plugin:credential', label: 'Fixture', group: 'plugins', mode: 'key', status: 'saved' };
  const status = factory(new Map([['fixture-plugin', [row]]]));
  assert.deepEqual((await status([{ id: 'unrelated' }])).rows, []);
  assert.deepEqual((await status([{ id: 'fixture-plugin' }])).rows, [row]);
}
export { registerVaultStorageChecks } from './storage-checks.ts';
