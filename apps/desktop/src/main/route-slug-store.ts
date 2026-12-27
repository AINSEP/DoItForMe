import { transaction } from '@difm/storage/transaction';
import type { DatabaseSync } from 'node:sqlite';
import { recordSlugBase } from '@difm/contracts';
import { openSlugAllocator, type SlugAllocator } from './route-slug-allocator.ts';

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
  const source = db.prepare(`SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?
    AND NOT EXISTS (SELECT 1 FROM route_slug_sources WHERE family = ?)`).get(table, key);
  if (!source) return;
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
    INSERT INTO route_slug_sources VALUES ('${key}');
  `);
}

// One indexed range per table: "." sorts directly after "-", so this covers a base and all its numbers.
const rangeOf = (table: string) => `SELECT slug FROM ${table} WHERE family = ? AND (slug = ? OR (slug >= ? AND slug < ?))`;

function slugWriter(db: DatabaseSync) {
  const allocator = openSlugAllocator({
    used: db.prepare(`${rangeOf('route_record_slugs')} UNION ALL ${rangeOf('route_slug_aliases')}`),
    occupied: db.prepare(`SELECT 1 FROM route_record_slugs WHERE family = ? AND slug = ? AND id != ?
      UNION ALL SELECT 1 FROM route_slug_aliases WHERE family = ? AND slug = ? AND id != ?`),
    own: db.prepare('SELECT slug FROM route_slug_aliases WHERE family = ? AND id = ?'),
  });
  const current = db.prepare('SELECT slug, base FROM route_record_slugs WHERE family = ? AND id = ?');
  const reserve = db.prepare('INSERT OR IGNORE INTO route_slug_aliases VALUES (?, ?, ?)');
  const remove = db.prepare('DELETE FROM route_record_slugs WHERE family = ? AND id = ?');
  const save = db.prepare(`INSERT INTO route_record_slugs VALUES (?, ?, ?, ?)
    ON CONFLICT(family,id) DO UPDATE SET slug = excluded.slug, base = excluded.base`);
  const apply = ({ family, id, title, deleted }: Omit<Change, 'seq'>) => {
    const row = current.get(family, id) as { slug: string; base: string } | undefined;
    const base = recordSlugBase(title, family.split(':')[0]!);
    if (row?.base === base && !deleted) return;
    if (row) reserve.run(family, row.slug, id);
    if (deleted) { remove.run(family, id); return; }
    save.run(family, id, allocator.allocate({ family, id, base }), base);
  };
  return { apply, write: (work: () => void) => writeSlugs({ db, allocator, work }) };
}

function writeSlugs({ db, allocator, work }: { db: DatabaseSync; allocator: SlugAllocator; work: () => void }) {
  try { transaction(db, work); }
  catch (error) {
    // A rolled-back write frees the numbers the allocator counted as taken.
    allocator.forget();
    throw error;
  }
}

// One indexed search per way of naming a record: a single OR condition reads every record of the family.
const addressQuery = `SELECT id, slug FROM (
  SELECT id, slug, 0 AS rank FROM route_record_slugs WHERE family = ? AND id = ?
  UNION ALL SELECT id, slug, 1 FROM route_record_slugs WHERE family = ? AND slug = ?
  UNION ALL SELECT r.id, r.slug, 1 FROM route_slug_aliases AS a
    JOIN route_record_slugs AS r ON r.family = a.family AND r.id = a.id WHERE a.family = ? AND a.slug = ?
) ORDER BY rank LIMIT 1`;

export function openRouteSlugStore(db: DatabaseSync, sources: readonly SlugSource[],
  { captureChildren, slugTitle }: { captureChildren?: (db: DatabaseSync) => void; slugTitle?: SlugTitle } = {}) {
  const readable = <C extends { family: string; id: string; title: string | null }>(change: C): C =>
    slugTitle ? { ...change, title: slugTitle(change.family, change.id, change.title) } : change;
  transaction(db, () => {
    for (const source of sources) capture(db, source);
    captureChildren?.(db);
  });
  const next = db.prepare('SELECT seq,family,id,title,deleted FROM route_slug_changes ORDER BY seq');
  const writer = slugWriter(db);
  const applied = db.prepare('DELETE FROM route_slug_changes WHERE seq <= ?');
  const flush = () => {
    const changes = next.all() as Change[];
    if (!changes.length) return;
    writer.write(() => {
      for (const change of changes) writer.apply(readable(change));
      applied.run(changes.at(-1)!.seq);
    });
  };
  const lookup = db.prepare(addressQuery);
  flush();
  return {
    observe: (family: string, records: readonly { id: string; title: string | null }[]) => {
      writer.write(() => {
        for (const record of records) writer.apply(readable({ family, ...record, deleted: 0 }));
      });
    },
    lookup: (family: string, address: string) => {
      flush();
      const row = lookup.get(family, address, family, address, family, address) as Address | undefined;
      return row && { ...row };
    },
  };
}
