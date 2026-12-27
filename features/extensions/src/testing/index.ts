import { deepStrictEqual, throws } from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { createExternalMcpStore, type ExternalMcpStore, type McpSource } from '../adapters/external-mcp-store.ts';

export function createMemoryMcpStore(): ExternalMcpStore {
  const sources = new Map<string, McpSource>();
  const catalogs = new Map<string, NonNullable<ReturnType<ExternalMcpStore['catalog']>>>();
  const grants = new Map<string, ReturnType<ExternalMcpStore['grants']>>();
  return {
    // No Trash here, so nothing is ever purged and the listener never runs.
    onAddressPurged: () => {},
    list: () => Array.from(sources.values(), (source) => structuredClone(source)),
    add: (source) => {
      if (sources.has(source.id)) throw new Error('This integration already exists.');
      sources.set(source.id, structuredClone(source));
    },
    update: (source) => { if (sources.has(source.id)) sources.set(source.id, structuredClone(source)); },
    remove: ({ id }) => { sources.delete(id); catalogs.delete(id); grants.delete(id); },
    catalog: ({ id }) => structuredClone(catalogs.get(id)),
    saveCatalog: ({ id, tools, verifiedAt }) => {
      if (!sources.has(id)) throw new Error('This integration is unavailable.');
      catalogs.set(id, { tools: structuredClone([...tools]), verifiedAt });
    },
    grants: ({ id }) => structuredClone(grants.get(id) ?? new Map()),
    setGrant: ({ id, tool, grant, fingerprint }) => {
      if (!grant) { grants.get(id)?.delete(tool); return; }
      if (!sources.has(id)) throw new Error('This integration is unavailable.');
      const scoped = grants.get(id) ?? new Map();
      scoped.set(tool, { mode: grant, fingerprint });
      grants.set(id, scoped);
    },
  };
}

export function createSqliteMcpFixture(file = ':memory:') {
  const db = new DatabaseSync(file, { enableForeignKeyConstraints: true });
  return { store: createExternalMcpStore({ db }), close: () => db.close() };
}

export function runExternalMcpStoreContractTests(factory: () => { store: ExternalMcpStore; close(): void }) {
  const { store, close } = factory();
  try {
    const first = { id: 'fixture-a', config: { transport: 'http', label: 'Fixture A', url: 'https://example.test/mcp' } } as const;
    const second = { id: 'fixture-b', config: { ...first.config, label: 'Fixture B' } } as const;
    store.add(first);
    store.add(second);
    throws(() => store.add(first));
    deepStrictEqual(store.list().map(({ id }) => id), [first.id, second.id]);
    store.setGrant({ id: first.id, tool: 'kept', grant: 'read', fingerprint: 'kept-v1' });
    store.update({ ...first, config: { ...first.config, label: 'Fixture A updated' } });
    deepStrictEqual(store.list()[0]?.config.label, 'Fixture A updated');
    deepStrictEqual(store.grants(first).get('kept'), { mode: 'read', fingerprint: 'kept-v1' });
    store.setGrant({ id: first.id, tool: 'kept', grant: null, fingerprint: 'kept-v1' });
    store.setGrant({ id: first.id, tool: 'lookup', grant: 'read', fingerprint: 'read-v1' });
    store.setGrant({ id: second.id, tool: 'lookup', grant: 'write', fingerprint: 'write-v2' });
    deepStrictEqual(store.grants(first).get('lookup'), { mode: 'read', fingerprint: 'read-v1' });
    store.setGrant({ id: first.id, tool: 'lookup', grant: null, fingerprint: 'read-v1' });
    deepStrictEqual(store.grants(first).size, 0);
    const catalog = { id: second.id, verifiedAt: '2026-12-06T00:00:00.000Z', tools: [] };
    store.saveCatalog(catalog);
    deepStrictEqual(store.catalog(second), { verifiedAt: catalog.verifiedAt, tools: catalog.tools });
    store.remove(second);
    deepStrictEqual(store.grants(second).size, 0);
    deepStrictEqual(store.catalog(second), undefined);
    throws(() => store.saveCatalog(catalog));
  } finally {
    close();
  }
}
