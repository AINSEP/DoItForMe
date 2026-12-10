import { DatabaseSync } from 'node:sqlite';
import { createSqliteCatalogStoreFactory } from '@jini-ai/registry/tool-catalog-builder/sqlite';
import type { CatalogStoreFactory } from '@jini-ai/registry/tool-catalog-builder';

// Since Jini 0.7.12 the catalog runs on Node's built-in driver and manages its own transactions.
function openStore() {
  return createSqliteCatalogStoreFactory({ db: new DatabaseSync(':memory:') });
}

// One in-memory FTS index per process. A scoped catalog only ranks, and can never
// read from the preceding turn's index: switching snapshots replaces all rows.
export function createDesktopSearchStore(): CatalogStoreFactory {
  let factory: ReturnType<typeof openStore> | undefined;
  let active: object | undefined;
  let query: ReturnType<CatalogStoreFactory['create']>;
  return { create: (snapshot) => {
    const activate = () => {
      if (active !== snapshot) {
        query = (factory ??= openStore()).create(snapshot);
        active = snapshot;
      }
      return query;
    };
    return { search: (...args) => activate().search(...args), describe: (...args) => activate().describe(...args) };
  } };
}
