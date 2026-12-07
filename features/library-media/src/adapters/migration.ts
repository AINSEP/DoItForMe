export const libraryMigration = `
  CREATE TABLE IF NOT EXISTS library_items (
    id TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('image', 'video', 'document', 'other')),
    mime TEXT NOT NULL,
    size INTEGER NOT NULL CHECK (size >= 0),
    sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags)),
    source TEXT NOT NULL,
    created TEXT NOT NULL,
    shared INTEGER NOT NULL DEFAULT 0 CHECK (shared IN (0, 1))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS library_items_sha256 ON library_items (sha256);
  CREATE TABLE IF NOT EXISTS library_links (
    item_id TEXT NOT NULL REFERENCES library_items(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('task', 'chat', 'plugin')),
    target_id TEXT NOT NULL,
    PRIMARY KEY (item_id, kind, target_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS library_links_target ON library_links (kind, target_id, item_id);
`;

export const mediaHistoryMigration = `
  CREATE TABLE IF NOT EXISTS library_media_history (
    seq INTEGER PRIMARY KEY, item_id TEXT NOT NULL REFERENCES library_items(id) ON DELETE CASCADE,
    previous TEXT NOT NULL, resulting_revision TEXT NOT NULL, sha256 TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS library_media_history_item ON library_media_history (item_id, seq);
  CREATE INDEX IF NOT EXISTS library_media_history_blob ON library_media_history (sha256);
`;
