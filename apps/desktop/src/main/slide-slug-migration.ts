import type { DatabaseSync } from 'node:sqlite';
import { allocateRecordSlug } from '@difm/contracts';
import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { sqliteClient } from './sqlite-client.ts';

export function migrateSlideSlugs({ db, file }: { db: DatabaseSync; file: string }) {
  const checksum = '7bd7204477a40d9ecbee9a2ab598d8de499bd74f194c1b9ba9c5fe8001f507ba';
  return migrate({
    kernel: sqliteKernel({ source: sqliteClient({ db, file }) }),
    ledgerTable: 'difm_slide_slug_migrations',
    steps: [{
      id: '0001_deck_slugs',
      checksum,
      up: async (kernel) => {
        const ddl = `CREATE TABLE IF NOT EXISTS office_slide_decks (
  id TEXT PRIMARY KEY, revision INTEGER NOT NULL, draft TEXT NOT NULL, history TEXT NOT NULL
) STRICT;
ALTER TABLE office_slide_decks ADD COLUMN slug TEXT;
CREATE UNIQUE INDEX office_slide_deck_slug ON office_slide_decks (slug);
CREATE TABLE office_slide_deck_aliases (
  slug TEXT PRIMARY KEY, deck_id TEXT NOT NULL REFERENCES office_slide_decks(id) ON DELETE CASCADE
) STRICT;`;

        const archiveTrigger = `CREATE TRIGGER office_slide_archive_slug AFTER UPDATE OF slug ON office_slide_decks
WHEN OLD.slug IS NOT NULL AND NEW.slug IS NOT OLD.slug BEGIN
  INSERT OR IGNORE INTO office_slide_deck_aliases (slug, deck_id) VALUES (OLD.slug, OLD.id);
END;`;
        if (sourceChecksum({ text: ddl + archiveTrigger }) !== checksum) throw new Error('Slide slug migration checksum changed.');
        await executeDdl({ kernel, ddl });
        db.exec(archiveTrigger);
        const rows = db.prepare("SELECT id, json_extract(draft, '$.title') AS title FROM office_slide_decks ORDER BY rowid")
          .all() as { id: string; title: string | null }[];
        const exists = db.prepare('SELECT 1 FROM office_slide_decks WHERE slug = ?');
        const write = db.prepare('UPDATE office_slide_decks SET slug = ? WHERE id = ?');
        for (const { id, title } of rows) {
          write.run(allocateRecordSlug(title, 'deck', (candidate) => Boolean(exists.get(candidate))), id);
        }
      },
    }],
  }, { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}
