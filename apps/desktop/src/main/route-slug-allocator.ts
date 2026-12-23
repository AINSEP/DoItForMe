import type { DatabaseSync, StatementSync } from 'node:sqlite';

type Request = { family: string; id: string; base: string };

/** The number a slug takes under a base: the base itself is 1, "base-7" is 7. */
function slugNumber(slug: string, base: string) {
  if (slug === base) return 1;
  const suffix = slug.startsWith(base + '-') ? slug.slice(base.length + 1) : '';
  return /^(?:[2-9]|[1-9]\d+)$/u.test(suffix) ? Number(suffix) : undefined;
}

const numbered = (base: string, index: number) => index === 1 ? base : `${base}-${index}`;

/** Every number already used under this base, read once: "." sorts directly after "-". */
function firstUnused({ read, family, base }: { read: StatementSync; family: string; base: string }) {
  const range = [family, base, base + '-', base + '.'];
  const rows = read.all(...range, ...range) as { slug: string }[];
  const taken = new Set(rows.map(({ slug }) => slugNumber(slug, base)));
  let index = 1;
  while (taken.has(index)) index++;
  return index;
}

/**
 * The lowest number that is free, or already the record's own. Titleless records (every chat message)
 * share one base, so probing from 1 for each of them is quadratic. Slugs are never released (a replaced
 * or deleted one stays as an alias), so the lowest free number only moves up and can be remembered.
 */
export function openSlugAllocator(db: DatabaseSync) {
  const floors = new Map<string, number>();
  const rangeOf = (table: string) => `SELECT slug FROM ${table} WHERE family = ? AND (slug = ? OR (slug >= ? AND slug < ?))`;
  const used = db.prepare(`${rangeOf('route_record_slugs')} UNION ALL ${rangeOf('route_slug_aliases')}`);
  const occupied = db.prepare(`SELECT 1 FROM route_record_slugs WHERE family = ? AND slug = ? AND id != ?
    UNION ALL SELECT 1 FROM route_slug_aliases WHERE family = ? AND slug = ? AND id != ?`);
  const own = db.prepare('SELECT slug FROM route_slug_aliases WHERE family = ? AND id = ?');
  const free = ({ family, id, base }: Request) => {
    const key = `${family}\0${base}`;
    let index = floors.get(key) ?? firstUnused({ read: used, family, base });
    while (occupied.get(family, numbered(base, index), id, family, numbered(base, index), id)) index++;
    floors.set(key, index);
    return index;
  };
  return {
    allocate: (request: Request) => {
      const earlier = (own.all(request.family, request.id) as { slug: string }[])
        .flatMap(({ slug }) => slugNumber(slug, request.base) ?? []);
      return numbered(request.base, Math.min(free(request), ...earlier));
    },
    forget: () => floors.clear(),
  };
}

export type SlugAllocator = ReturnType<typeof openSlugAllocator>;
