import type { DatabaseSync } from 'node:sqlite';
import type { MemoryEntry, MemoryStorage } from './model.js';

type Sqlite = Pick<DatabaseSync, 'prepare'>;
type MemoryRow = Omit<MemoryEntry, 'pinned'> & { pinned: number };

const fields = 'e.id, e.text, e.kind, e.state, e.pinned, e.source, e.source_run_id AS sourceRunId, e.created_at AS createdAt, e.used_at AS usedAt';
const newest = 'e.created_at DESC, e.id';
const recent = `COALESCE(e.used_at, e.created_at) DESC, ${newest}`;
const fts = 'FROM memory_entries_fts JOIN memory_entries e ON e.entry_rowid = memory_entries_fts.rowid';

function readRows({ rows }: { rows: unknown[] }): MemoryEntry[] {
  return (rows as MemoryRow[]).map((row) => ({ ...row, pinned: row.pinned === 1 }));
}

function bindWrites({ db }: { db: Sqlite }): Pick<MemoryStorage, 'insert' | 'edit' | 'pin' | 'decide' | 'delete' | 'touch'> {
  const duplicate = db.prepare('SELECT id FROM memory_entries WHERE kind = ? AND text = ?');
  const insert = db.prepare(`
    INSERT INTO memory_entries (id, text, kind, state, pinned, source, source_run_id, created_at)
    SELECT ?, ?, ?, ?, 0, ?, ?, ?
    WHERE ? = 'accepted' OR (
      (SELECT COUNT(*) FROM memory_entries WHERE state = 'candidate') < 200
      AND (SELECT COUNT(*) FROM memory_entries WHERE state = 'candidate' AND source_run_id = ?) < 8
    ) ON CONFLICT(kind, text) DO NOTHING
  `);
  const edit = db.prepare(`
    UPDATE memory_entries SET text = ?, kind = ? WHERE id = ? AND state = 'accepted'
    AND NOT EXISTS (SELECT 1 FROM memory_entries WHERE kind = ? AND text = ? AND id <> ?)
  `);
  const find = db.prepare("SELECT id FROM memory_entries WHERE id = ? AND state = 'accepted'");
  const pin = db.prepare("UPDATE memory_entries SET pinned = ? WHERE id = ? AND state = 'accepted'");
  const accept = db.prepare("UPDATE memory_entries SET state = 'accepted' WHERE id = ? AND state = 'candidate'");
  const reject = db.prepare("DELETE FROM memory_entries WHERE id = ? AND state = 'candidate'");
  const remove = db.prepare("DELETE FROM memory_entries WHERE id = ? AND state = 'accepted'");
  const touch = db.prepare(`
    UPDATE memory_entries SET used_at = ? WHERE state = 'accepted' AND id IN (SELECT value FROM json_each(?))
  `);
  return {
    insert: ({ id, text, kind, state, source, sourceRunId, createdAt }) => {
      if (insert.run(id, text, kind, state, source, sourceRunId, createdAt, state, sourceRunId).changes) return 'saved';
      return duplicate.get(kind, text) ? 'duplicate' : 'full';
    },
    edit: ({ id, text, kind }) => {
      if (edit.run(text, kind, id, kind, text, id).changes) return 'saved';
      return find.get(id) ? 'duplicate' : 'missing';
    },
    pin: ({ id, pinned }) => Boolean(pin.run(Number(pinned), id).changes),
    decide: ({ id, accept: decision }) => Boolean((decision ? accept : reject).run(id).changes),
    delete: ({ id }) => Boolean(remove.run(id).changes),
    touch: ({ ids, at }) => { if (ids.length) touch.run(at, JSON.stringify(ids)); },
  };
}

export function createSqliteMemoryStorage({ db }: { db: Sqlite }): MemoryStorage {
  const list = db.prepare(`
    SELECT ${fields} FROM memory_entries e WHERE state = ? ORDER BY e.pinned DESC, ${newest} LIMIT ? OFFSET ?
  `);
  const matchPage = db.prepare(`
    SELECT ${fields} ${fts} WHERE memory_entries_fts MATCH ? AND e.state = ?
    ORDER BY e.pinned DESC, bm25(memory_entries_fts), ${newest} LIMIT ? OFFSET ?
  `);
  const pinnedOrRecent = db.prepare(`
    SELECT ${fields} FROM memory_entries e WHERE state = 'accepted' AND pinned = ? ORDER BY ${recent} LIMIT ?
  `);
  const relevant = db.prepare(`
    SELECT ${fields} ${fts} WHERE memory_entries_fts MATCH ? AND e.state = 'accepted' AND e.pinned = 0
    ORDER BY bm25(memory_entries_fts), ${recent} LIMIT ?
  `);
  return {
    ...bindWrites({ db }),
    list: ({ state, match, limit, offset }) =>
      readRows({ rows: match ? matchPage.all(match, state, limit, offset) : list.all(state, limit, offset) }),
    pinned: ({ limit }) => readRows({ rows: pinnedOrRecent.all(1, limit) }),
    unpinned: ({ match, limit }) => readRows({ rows: match ? relevant.all(match, limit) : pinnedOrRecent.all(0, limit) }),
  };
}
