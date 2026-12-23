import { transaction } from '@difm/storage/transaction';
import type { DatabaseSync } from 'node:sqlite';
import { allocateRecordSlug, recordSlugBase } from '@difm/contracts';

type Change = { seq: number; family: string; id: string; title: string | null; deleted: number };
type Address = { id: string; slug: string };

/** Source expressions are application constants, never renderer or model inputs. */
export type SlugSource = {
  family: string; table: string; id?: string; title: string; when?: string;
  /** Names the installed triggers. A family that moves to another table needs a new one. */
  capture?: string;
};

/** Text a readable address may use for a record; null gives the plain "untitled" address. */
export type SlugTitle = (family: string, id: string, title: string | null) => string | null;

function capture(db: DatabaseSync, { family, table, id = 'id', title, when = '1', capture: key = family }: SlugSource) {
  const source = db.prepare('SELECT name FROM sqlite_schema WHERE type = ? AND name = ?').get('table', table);
  if (!source || db.prepare('SELECT family FROM route_slug_sources WHERE family = ?').get(key)) return;
  const changes = 'INSERT INTO route_slug_changes (family,id,title,deleted)';
  db.exec(`
    ${changes} SELECT '${family}', CAST(row.${id} AS TEXT), ${title}, 0 FROM ${table} AS row WHERE ${when} ORDER BY row.${id};
    CREATE TRIGGER "route_slug_${key}_insert" AFTER INSERT ON ${table} FOR EACH ROW BEGIN
      ${changes} SELECT '${family}', CAST(row.${id} AS TEXT), ${title}, 0 FROM ${table} AS row WHERE row.${id} = new.${id} AND (${when});
    END;
    CREATE TRIGGER "route_slug_${key}_update" AFTER UPDATE ON ${table} FOR EACH ROW BEGIN
      ${changes} SELECT '${family}', CAST(row.${id} AS TEXT), ${title}, NOT (${when}) FROM ${table} AS row WHERE row.${id} = new.${id}
        AND ((${title.replaceAll('row.', 'old.')}) IS NOT (${title.replaceAll('row.', 'new.')})
          OR (${when.replaceAll('row.', 'old.')}) IS NOT (${when.replaceAll('row.', 'new.')}));
    END;
    CREATE TRIGGER "route_slug_${key}_delete" AFTER DELETE ON ${table} FOR EACH ROW BEGIN
      ${changes} VALUES ('${family}', old.${id}, NULL, 1);
    END;
  `);
  db.prepare('INSERT INTO route_slug_sources VALUES (?)').run(key);
}

function applyChange(db: DatabaseSync, { family, id, title, deleted }: Omit<Change, 'seq'>) {
  const current = db.prepare('SELECT slug, base FROM route_record_slugs WHERE family = ? AND id = ?').get(family, id);
  const base = recordSlugBase(title, family.split(':')[0]!);
  if (current?.base === base && !deleted) return;
  const reserve = db.prepare('INSERT OR IGNORE INTO route_slug_aliases VALUES (?, ?, ?)');
  if (current) reserve.run(family, current.slug!, id);
  if (deleted) {
    db.prepare('DELETE FROM route_record_slugs WHERE family = ? AND id = ?').run(family, id);
    return;
  }
  const occupied = db.prepare(`SELECT 1 FROM route_record_slugs WHERE family = ? AND slug = ? AND id != ?
    UNION ALL SELECT 1 FROM route_slug_aliases WHERE family = ? AND slug = ? AND id != ?`);
  const slug = allocateRecordSlug(title, family.split(':')[0]!, (key) => Boolean(occupied.get(family, key, id, family, key, id)));
  db.prepare(`INSERT INTO route_record_slugs VALUES (?, ?, ?, ?)
    ON CONFLICT(family,id) DO UPDATE SET slug = excluded.slug, base = excluded.base`).run(family, id, slug, base);
}

export function openRouteSlugStore(db: DatabaseSync, sources: readonly SlugSource[],
  { captureChildren, slugTitle }: { captureChildren?: (db: DatabaseSync) => void; slugTitle?: SlugTitle } = {}) {
  const readable = <C extends { family: string; id: string; title: string | null }>(change: C): C =>
    slugTitle ? { ...change, title: slugTitle(change.family, change.id, change.title) } : change;
  transaction(db, () => {
    for (const source of sources) capture(db, source);
    captureChildren?.(db);
  });
  const next = db.prepare('SELECT seq,family,id,title,deleted FROM route_slug_changes ORDER BY seq');
  const flush = () => {
    const changes = next.all() as Change[];
    if (!changes.length) return;
    transaction(db, () => {
      for (const change of changes) applyChange(db, readable(change));
      db.prepare('DELETE FROM route_slug_changes WHERE seq <= ?').run(changes.at(-1)!.seq);
    });
  };
  const lookup = db.prepare(`SELECT id,slug FROM route_record_slugs WHERE family = ? AND
    (id = ? OR slug = ? OR id = (SELECT id FROM route_slug_aliases WHERE family = ? AND slug = ?))
    ORDER BY id = ? DESC LIMIT 1`);
  flush();
  return {
    observe: (family: string, records: readonly { id: string; title: string | null }[]) => {
      transaction(db, () => {
        for (const record of records) applyChange(db, readable({ family, ...record, deleted: 0 }));
      });
    },
    lookup: (family: string, address: string) => {
      flush();
      const row = lookup.get(family, address, address, family, address, address) as Address | undefined;
      return row && { ...row };
    },
  };
}
