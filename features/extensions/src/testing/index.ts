import { deepStrictEqual, throws } from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { createExternalMcpStore, type ExternalMcpStore, type McpSource } from '../adapters/external-mcp-store.ts';

export function createMemoryMcpStore(): ExternalMcpStore {
  const sources = new Map<string, McpSource>();
  const catalogs = new Map<string, NonNullable<ReturnType<ExternalMcpStore['catalog']>>>();
  return {
    // No Trash here, so nothing is ever purged and the listener never runs.
    onAddressPurged: () => {},
    list: () => Array.from(sources.values(), (source) => structuredClone(source)),
    add: (source) => {
      if (sources.has(source.id)) throw new Error('This integration already exists.');
      sources.set(source.id, structuredClone(source));
    },
    update: (source) => { if (sources.has(source.id)) sources.set(source.id, structuredClone(source)); },
    remove: ({ id }) => { sources.delete(id); catalogs.delete(id); },
    catalog: ({ id }) => structuredClone(catalogs.get(id)),
    saveCatalog: ({ id, tools, verifiedAt }) => {
      if (!sources.has(id)) throw new Error('This integration is unavailable.');
      catalogs.set(id, { tools: structuredClone([...tools]), verifiedAt });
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
    store.update({ ...first, config: { ...first.config, label: 'Fixture A updated' } });
    deepStrictEqual(store.list()[0]?.config.label, 'Fixture A updated');
    const catalog = { id: second.id, verifiedAt: '2026-12-06T00:00:00.000Z', tools: [] };
    store.saveCatalog(catalog);
    deepStrictEqual(store.catalog(second), { verifiedAt: catalog.verifiedAt, tools: catalog.tools });
    store.remove(second);
    deepStrictEqual(store.catalog(second), undefined);
    throws(() => store.saveCatalog(catalog));
  } finally {
    close();
  }
}
