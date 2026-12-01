// Run once under the host's migration transaction on its existing app database.
export const memorySchemaV1 = `
  CREATE TABLE IF NOT EXISTS memory_entries (
    entry_rowid INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    text TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('fact', 'preference', 'instruction')),
    state TEXT NOT NULL CHECK (state IN ('accepted', 'candidate')),
    pinned INTEGER NOT NULL CHECK (pinned IN (0, 1) AND (state = 'accepted' OR pinned = 0)),
    source TEXT NOT NULL CHECK (source IN ('user', 'assistant')),
    source_run_id TEXT,
    created_at INTEGER NOT NULL,
    used_at INTEGER,
    CHECK ((source = 'assistant') = (source_run_id IS NOT NULL)),
    CHECK (state = 'accepted' OR source = 'assistant'),
    UNIQUE (kind, text)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS memory_entries_recall ON memory_entries(state, pinned, COALESCE(used_at, created_at) DESC, created_at DESC, id);
  CREATE INDEX IF NOT EXISTS memory_entries_candidates ON memory_entries(state, source_run_id);
  CREATE VIRTUAL TABLE IF NOT EXISTS memory_entries_fts USING fts5(
    text, content='memory_entries', content_rowid='entry_rowid', tokenize='unicode61'
  );
  CREATE TRIGGER IF NOT EXISTS memory_entries_fts_insert AFTER INSERT ON memory_entries BEGIN
    INSERT INTO memory_entries_fts (rowid, text) VALUES (new.entry_rowid, new.text);
  END;
  CREATE TRIGGER IF NOT EXISTS memory_entries_fts_delete AFTER DELETE ON memory_entries BEGIN
    INSERT INTO memory_entries_fts (memory_entries_fts, rowid, text) VALUES ('delete', old.entry_rowid, old.text);
  END;
  CREATE TRIGGER IF NOT EXISTS memory_entries_fts_update AFTER UPDATE OF text ON memory_entries WHEN old.text <> new.text BEGIN
    INSERT INTO memory_entries_fts (memory_entries_fts, rowid, text) VALUES ('delete', old.entry_rowid, old.text);
    INSERT INTO memory_entries_fts (rowid, text) VALUES (new.entry_rowid, new.text);
  END;
`;
