import type { SqliteClient } from '@jini-ai/core/contracts/storage';
import { z } from 'zod';
import { ftsTerms } from './notes.js';

export const stickyColor = z.enum(['yellow', 'green', 'blue', 'pink', 'gray']);
export const stickyTextLimit = 4_000;
export const stickyBounds = z.strictObject({
  x: z.number().int(), y: z.number().int(),
  width: z.number().int().positive(), height: z.number().int().positive(),
});
const metadata = z.strictObject({
  color: stickyColor, order: z.number().int().nonnegative(), pinned: z.boolean(),
  bounds: stickyBounds.optional(),
});
export type StickyBounds = z.infer<typeof stickyBounds>;
export type StickyMetadata = z.infer<typeof metadata>;
export type StickyNote = StickyMetadata & { id: string; title: string; text: string; revision: number };
type Row = { id: string; title: string; text: string; revision: number; sticky: string };

function decode({ sticky, ...row }: Row): StickyNote {
  return { ...row, ...metadata.parse(JSON.parse(sticky)) };
}

export function createSqliteStickies({ db, live }: { db: Pick<SqliteClient, 'prepare'>; live: (column: string) => string }) {
  const columns = 'n.id, n.title, n.body AS text, n.revision, n.sticky';
  const where = `n.sticky IS NOT NULL AND ${live('n.id')}`;
  const order = "ORDER BY json_extract(n.sticky, '$.order'), n.rowid";
  const get = db.prepare(`SELECT ${columns} FROM notes n WHERE n.id = ? AND ${where}`);
  const list = db.prepare(`SELECT ${columns} FROM notes n WHERE ${where} ${order}`);
  const pinned = db.prepare(`SELECT ${columns} FROM notes n WHERE ${where} AND json_extract(n.sticky, '$.pinned') = 1 ${order}`);
  const search = db.prepare(`SELECT ${columns} FROM notes_fts JOIN notes n ON notes_fts.rowid = n.rowid
    WHERE notes_fts MATCH ? AND ${where} ${order}`);
  const write = db.prepare(`UPDATE notes SET sticky = ? WHERE id = ? AND ${live('notes.id')}`);
  return {
    get: (id: string) => {
      const [row] = get.all(id) as Row[];
      return row && decode(row);
    },
    list: (query = '') => {
      const terms = ftsTerms({ query });
      const rows = terms ? search.all(terms) : query.trim() ? [] : list.all();
      return (rows as Row[]).map(decode);
    },
    pinned: () => (pinned.all() as Row[]).map(decode),
    save: (id: string, data: StickyMetadata | null) => {
      if (!write.run(data ? JSON.stringify(metadata.parse(data)) : null, id).changes) throw new Error('This sticky is unavailable.');
    },
  };
}
