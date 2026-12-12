import { transaction } from '@difm/storage/transaction';
import type { SqliteClient } from '@jini-ai/core/contracts/storage';
import { librarySearchKey } from '../core/library.js';
import type { LibraryItem, LibraryLink, LibraryQuery, LibraryRepository } from '../core/ports.js';
import { libraryMigration, mediaHistoryMigration } from './migration.js';

type Connection = Pick<SqliteClient, 'exec' | 'prepare' | 'inTransaction'>;
type Row = Omit<LibraryItem, 'tags' | 'shared'> & { tags: string; shared: number };
const columns = 'id, kind, mime, size, sha256, name, tags, source, created, shared';
const belongs = 'SELECT 1 FROM library_links WHERE item_id = library_items.id';

function decodeItem({ row }: { row: Row }): LibraryItem {
  return { ...row, tags: JSON.parse(row.tags) as string[], shared: row.shared === 1 };
}

function listItems({ db, input, live }: { db: Connection; input: LibraryQuery; live: string }) {
  const { query, tag, kinds, link, visibleToChat, mime, limit = 48, offset = 0 } = input;
  const where = [live];
  const args: (string | number)[] = [];
  if (query) {
    const key = librarySearchKey({ value: query });
    where.push('(instr(name_key, ?) > 0 OR EXISTS (SELECT 1 FROM json_each(tags) WHERE instr(value, ?) > 0))');
    args.push(key, key);
  }
  if (tag) {
    where.push('EXISTS (SELECT 1 FROM json_each(tags) WHERE value = ?)');
    args.push(librarySearchKey({ value: tag }));
  }
  if (kinds?.length) {
    where.push('kind IN (SELECT value FROM json_each(?))');
    args.push(JSON.stringify(kinds));
  }
  if (link) {
    where.push(`EXISTS (${belongs} AND kind = ? AND target_id = ?)`);
    args.push(link.kind, link.targetId);
  }
  if (visibleToChat !== undefined) {
    where.push(`(shared = 1 OR (source = ? AND EXISTS (${belongs} AND kind = 'chat' AND target_id = ?)))`);
    args.push(visibleToChat.source, visibleToChat.targetId);
  }
  if (mime) {
    where.push('mime = ?');
    args.push(mime);
  }
  const size = Math.min(200, Math.max(1, limit));
  const rows = db.prepare(`SELECT ${columns} FROM library_items WHERE ${where.join(' AND ')} ORDER BY rowid DESC LIMIT ? OFFSET ?`)
    .all(...args, size + 1, offset) as Row[];
  return { items: rows.slice(0, size).map((row) => decodeItem({ row })), more: rows.length > size };
}

function linkStatements({ db }: { db: Connection }) {
  const list = db.prepare('SELECT kind, target_id AS targetId FROM library_links WHERE item_id = ? ORDER BY kind, target_id');
  const insert = db.prepare('INSERT OR IGNORE INTO library_links (item_id, kind, target_id) VALUES (?, ?, ?)');
  const remove = db.prepare('DELETE FROM library_links WHERE item_id = ? AND kind = ? AND target_id = ?');
  return {
    // node:sqlite returns null-prototype rows. Expose plain links like the
    // memory repository and the decoded items, independent of the driver.
    links: ({ id }: { id: string }) => (list.all(id) as LibraryLink[]).map((row) => ({ ...row })),
    link: ({ id, link }: { id: string; link: LibraryLink }) => { insert.run(id, link.kind, link.targetId); },
    unlink: ({ id, link }: { id: string; link: LibraryLink }) => { remove.run(id, link.kind, link.targetId); },
  };
}

export function createSqliteLibraryRepository({ db, live = '1' }: { db: Connection; live?: string }): LibraryRepository {
  db.exec(libraryMigration + mediaHistoryMigration);
  const links = linkStatements({ db });
  const get = db.prepare(`SELECT ${columns} FROM library_items WHERE id = ? AND ${live}`);
  const hasBlob = db.prepare('SELECT 1 FROM library_items WHERE sha256 = ? UNION ALL SELECT 1 FROM library_media_history WHERE sha256 = ? LIMIT 1');
  const insert = db.prepare(`INSERT INTO library_items (${columns}, name_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const remove = db.prepare('DELETE FROM library_items WHERE id = ?');
  const tags = db.prepare('UPDATE library_items SET tags = ? WHERE id = ?');
  const share = db.prepare('UPDATE library_items SET shared = ? WHERE id = ?');
  const rename = db.prepare('UPDATE library_items SET name = ?, name_key = ? WHERE id = ?');
  return {
    ...links,
    get: ({ id }) => {
      const row = get.all(id)[0] as Row | undefined;
      return row && decodeItem({ row });
    },
    list: (input) => listItems({ db, input, live }),
    hasBlob: ({ sha256 }) => hasBlob.all(sha256, sha256).length > 0,
    tags: ({ id, tags: labels }) => { tags.run(JSON.stringify(labels), id); },
    share: ({ id, shared }) => { share.run(Number(shared), id); },
    rename: ({ id, name }) => { rename.run(name, librarySearchKey({ value: name }), id); },
    insert: ({ entries, onInsert }) => transaction(db, () => {
      for (const { item, link } of entries) {
        const { id, kind, mime, size, sha256, name, tags, source, created, shared } = item;
        insert.run(id, kind, mime, size, sha256, name, JSON.stringify(tags), source, created, Number(shared),
          librarySearchKey({ value: name }));
        if (link) links.link({ id, link });
      }
      onInsert?.(entries.map(({ item }) => item));
    }, 'savepoint'),
    delete: ({ id }) => { remove.run(id); },
  };
}
