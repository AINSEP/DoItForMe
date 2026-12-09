import type { DatabaseSync } from 'node:sqlite';
import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { sqliteClient } from './sqlite-client.ts';

export function migrateRouteSlugStorage({ db, file }: { db: DatabaseSync; file: string }) {
  const checksum = '5666c8240b494695a01a33ff3eb39208fc890b18f317a3db85c4b86634e7fa00';
  return migrate({
    kernel: sqliteKernel({ source: sqliteClient({ db, file }) }),
    ledgerTable: 'difm_route_slug_migrations',
    steps: [{ id: '0001_route_slug_index', checksum, up: async (kernel) => {
      const ddl = `CREATE TABLE IF NOT EXISTS route_record_slugs (
    family TEXT NOT NULL, id TEXT NOT NULL, slug TEXT NOT NULL, base TEXT NOT NULL,
    PRIMARY KEY (family, id)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS route_record_slug ON route_record_slugs(family, slug);
  CREATE TABLE IF NOT EXISTS route_slug_aliases (
    family TEXT NOT NULL, slug TEXT NOT NULL, id TEXT NOT NULL,
    PRIMARY KEY (family, slug)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS route_slug_changes (
    seq INTEGER PRIMARY KEY, family TEXT NOT NULL, id TEXT NOT NULL, title TEXT, deleted INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS route_slug_sources (family TEXT PRIMARY KEY) STRICT;`;
      if (sourceChecksum({ text: ddl }) !== checksum) throw new Error('Route slug migration checksum changed.');
      await executeDdl({ kernel, ddl });
    } }],
  }, { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}
