import type { DatabaseSync } from 'node:sqlite';
import type { MemoryEntry, MemoryStorage } from './model.js';

type Sqlite = Pick<DatabaseSync, 'prepare'>;
type MemoryRow = Omit<MemoryEntry, 'pinned'> & { pinned: number };

const fields = 'e.id, e.text, e.kind, e.conversation_id AS conversationId, e.state, e.pinned, e.source, e.source_run_id AS sourceRunId, e.created_at AS createdAt, e.used_at AS usedAt';
const newest = 'e.created_at DESC, e.id';
const recent = `COALESCE(e.used_at, e.created_at) DESC, ${newest}`;
const fts = 'FROM memory_entries_fts JOIN memory_entries e ON e.entry_rowid = memory_entries_fts.rowid';

function readRows({ rows }: { rows: unknown[] }): MemoryEntry[] {
  return (rows as MemoryRow[]).map((row) => ({ ...row, pinned: row.pinned === 1 }));
}

function bindWrites({ db }: { db: Sqlite }): Pick<MemoryStorage, 'insert' | 'getCandidate' | 'edit' | 'pin' | 'decide' | 'delete' | 'touch'> {
  const duplicate = db.prepare('SELECT id FROM memory_entries WHERE kind = ? AND text = ? AND conversation_id = ?');
  const insert = db.prepare(`
    INSERT INTO memory_entries (id, text, kind, state, pinned, source, source_run_id, created_at, conversation_id)
    SELECT ?, ?, ?, ?, 0, ?, ?, ?, ?
    WHERE ? = 'accepted' OR (
      (SELECT COUNT(*) FROM memory_entries WHERE state = 'candidate') < 200
      AND (SELECT COUNT(*) FROM memory_entries WHERE state = 'candidate' AND source_run_id = ?) < 8
    ) ON CONFLICT(kind, text, conversation_id) DO NOTHING
  `);
  const edit = db.prepare(`
    UPDATE memory_entries SET text = ?, kind = ?, conversation_id = COALESCE(?, conversation_id) WHERE id = ?
    AND NOT EXISTS (SELECT 1 FROM memory_entries existing WHERE existing.kind = ? AND existing.text = ?
      AND existing.conversation_id = COALESCE(?, memory_entries.conversation_id) AND existing.id <> ?)
  `);
  const find = db.prepare('SELECT id FROM memory_entries WHERE id = ?');
  const candidate = db.prepare(`SELECT ${fields} FROM memory_entries e WHERE id = ? AND state = 'candidate'`);
  const pin = db.prepare("UPDATE memory_entries SET pinned = ? WHERE id = ? AND state = 'accepted'");
  const accept = db.prepare("UPDATE memory_entries SET state = 'accepted' WHERE id = ? AND state = 'candidate'");
  const reject = db.prepare("DELETE FROM memory_entries WHERE id = ? AND state = 'candidate'");
  const remove = db.prepare('DELETE FROM memory_entries WHERE id = ?');
  const touch = db.prepare(`
    UPDATE memory_entries SET used_at = ? WHERE state = 'accepted' AND id IN (SELECT value FROM json_each(?))
  `);
  return {
    insert: ({ id, text, kind, state, source, sourceRunId, createdAt, conversationId }) => {
      if (insert.run(id, text, kind, state, source, sourceRunId, createdAt, conversationId, state, sourceRunId).changes) return 'saved';
      return duplicate.get(kind, text, conversationId) ? 'duplicate' : 'full';
    },
    getCandidate: ({ id }) => readRows({ rows: candidate.all(id) })[0],
    edit: ({ id, text, kind, conversationId = null }) => {
      if (edit.run(text, kind, conversationId, id, kind, text, conversationId, id).changes) return 'saved';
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
    SELECT ${fields} FROM memory_entries e WHERE state = ? AND (? IS NULL OR e.conversation_id IN ('', ?)) ORDER BY e.pinned DESC, ${newest} LIMIT ? OFFSET ?
  `);
  const count = db.prepare('SELECT COUNT(*) AS total FROM memory_entries WHERE state = ?');
  const matchPage = db.prepare(`
    SELECT ${fields} ${fts} WHERE memory_entries_fts MATCH ? AND e.state = ? AND (? IS NULL OR e.conversation_id IN ('', ?))
    ORDER BY e.pinned DESC, bm25(memory_entries_fts), ${newest} LIMIT ? OFFSET ?
  `);
  const pinnedOrRecent = db.prepare(`
    SELECT ${fields} FROM memory_entries e WHERE state = 'accepted' AND pinned = ? AND e.conversation_id IN ('', ?) ORDER BY ${recent} LIMIT ?
  `);
  const relevant = db.prepare(`
    SELECT ${fields} ${fts} WHERE memory_entries_fts MATCH ? AND e.state = 'accepted' AND e.pinned = 0 AND e.conversation_id IN ('', ?)
    ORDER BY bm25(memory_entries_fts), ${recent} LIMIT ?
  `);
  return {
    ...bindWrites({ db }),
    count: (state) => Number(count.get(state)?.total),
    list: ({ state, match, limit, offset, conversationId = null }) =>
      readRows({ rows: match ? matchPage.all(match, state, conversationId, conversationId, limit, offset) : list.all(state, conversationId, conversationId, limit, offset) }),
    pinned: ({ limit, conversationId }) => readRows({ rows: pinnedOrRecent.all(1, conversationId, limit) }),
    unpinned: ({ match, limit, conversationId }) => readRows({ rows: match ? relevant.all(match, conversationId, limit) : pinnedOrRecent.all(0, conversationId, limit) }),
  };
}
