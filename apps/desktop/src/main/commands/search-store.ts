import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SqliteDb } from '@jini-ai/core/contracts/storage';
import { createSqliteCatalogStoreFactory } from '@jini-ai/registry/tool-catalog-builder/sqlite';
import type { CatalogStoreFactory } from '@jini-ai/registry/tool-catalog-builder';
import { sqliteClient, sqliteTransaction } from '../sqlite-client.ts';

function openStore() {
  const file = ':memory:';
  const db = new DatabaseSync(file);
  const client = sqliteClient({ db, file });
  return createSqliteCatalogStoreFactory({ db: {
    ...client,
    get inTransaction() { return db.isTransaction; },
    get open() { return db.isOpen; },
    prepare: ((source: string) => {
      const statement = db.prepare(source);
      return { ...client.prepare(source), get: (...params: SQLInputValue[]) => statement.get(...params) };
    }) as SqliteDb['prepare'],
    transaction: <Args extends unknown[], Result>(body: (...args: Args) => Result) => {
      const run = (...args: Args) => {
        let result!: Result;
        sqliteTransaction({ db, work: () => { result = body(...args); } });
        return result;
      };
      return Object.assign(run, { deferred: run, immediate: run, exclusive: run });
    },
  } satisfies SqliteDb });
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
