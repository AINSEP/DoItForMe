import type { DatabaseSync } from 'node:sqlite';
import type { TrashService } from './service.ts';

/** Registers a host-owned SQLite collection. Identifiers and expressions are defined in source. */
export function registerTrashTable(trash: TrashService, name: string, db: DatabaseSync, table: string, {
  title, kind, key = 'id', slug = 'NULL', where = '1', changed, remove, restore, beforePurge, ownerOnlyRestore,
}: {
  title: string; kind: string; key?: string; slug?: string; where?: string; changed?: () => void; ownerOnlyRestore?: boolean;
  remove?: (id: string) => void;
  restore?: (id: string) => void;
  beforePurge?: (id: string) => void;
}) {
  const details = db.prepare(`SELECT ${title} AS title, ${kind} AS kind, ${slug} AS slug FROM ${table} WHERE (${key}) = ? AND (${where})`);
  const exists = db.prepare(`SELECT 1 FROM ${table} WHERE (${key}) = ?`);
  const purge = db.prepare(`DELETE FROM ${table} WHERE (${key}) = ?`);
  trash.register(name, { db, changed, remove, ownerOnlyRestore,
    details: (id) => details.get(id) as { title: string | null; kind: string; slug: string | null } | undefined,
    restore: ({ recordId }) => {
      if (!exists.get(recordId)) throw new Error('The original record is missing.');
      restore?.(recordId);
    },
    purge: ({ recordId }) => { beforePurge?.(recordId); purge.run(recordId); },
  });
}

/** Retain the payload separately when a live record has a reusable unique key. */
export function registerSnapshotTable(trash: TrashService, name: string, db: DatabaseSync, table: string, {
  columns, key, details, conflict, changed, prepareRestore,
}: {
  columns: readonly string[]; key: string;
  details: (row: Record<string, unknown>) => { title: string; kind: string; slug?: string };
  conflict: string; changed?: () => void;
  prepareRestore?: (snapshot: string | null) => string;
}) {
  const where = ` WHERE (${key}) = ?`;
  const read = db.prepare(`SELECT ${columns.join(', ')} FROM ${table}` + where);
  const remove = db.prepare(`DELETE FROM ${table}` + where);
  const values = columns.map((column) => `json_extract(?, '$.${column}')`).join(', ');
  const insert = db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${values}) ON CONFLICT DO NOTHING`);
  trash.register(name, {
    db, changed,
    details: (id) => {
      const row = read.get(id);
      if (row) return details(row);
    },
    remove: (id) => {
      const snapshot = JSON.stringify(read.get(id));
      remove.run(id);
      return snapshot;
    },
    restore: ({ snapshot }) => {
      const payload = prepareRestore ? prepareRestore(snapshot) : snapshot;
      if (!insert.run(...columns.map(() => payload)).changes) throw new Error(conflict);
    },
  });
}
