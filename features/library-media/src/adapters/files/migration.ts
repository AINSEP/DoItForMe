import type { DatabaseSync } from 'node:sqlite';
import { executeDdl, migrate } from '@jini-ai/db/migrate';

type Kernel = Parameters<typeof executeDdl>[0]['kernel'];

export function migrateFiles({ db, kernel }: { db: DatabaseSync; kernel: Kernel }) {
  return migrate({ kernel, ledgerTable: 'difm_files_migrations', steps: [
    {
      id: '0001_files',
      checksum: 'c5e5350862961338e324309626cf279688c8406019fc5bd77bc8ba0a584dec41',
      up: async (kernel) => {
        await executeDdl({ kernel, ddl: `
          CREATE TABLE IF NOT EXISTS file_folders (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, parent_id TEXT, color TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL
          ) STRICT;
          CREATE TABLE IF NOT EXISTS file_placements (item_key TEXT NOT NULL, folder_id TEXT NOT NULL, placed INTEGER NOT NULL, PRIMARY KEY (item_key, folder_id)) STRICT;
          CREATE TABLE IF NOT EXISTS file_folder_labels (
            folder_id TEXT NOT NULL, label TEXT NOT NULL, PRIMARY KEY (folder_id, label)
          ) STRICT;
          CREATE TABLE IF NOT EXISTS file_tags (item_key TEXT PRIMARY KEY, tags TEXT NOT NULL) STRICT;
          CREATE TABLE IF NOT EXISTS file_view_preferences (id INTEGER PRIMARY KEY CHECK(id = 1), state TEXT NOT NULL) STRICT;
        ` });
        // Older profiles could store one placement per item. Copy each row and timestamp intact.
        const columns = db.prepare('PRAGMA table_info(file_placements)').all() as { name: string; pk: number }[];
        if (!columns.some(({ name, pk }) => name === 'folder_id' && pk)) {
          await executeDdl({ kernel, ddl: `
            ALTER TABLE file_placements RENAME TO file_placements_legacy;
            CREATE TABLE file_placements (item_key TEXT NOT NULL, folder_id TEXT NOT NULL, placed INTEGER NOT NULL, PRIMARY KEY (item_key, folder_id)) STRICT;
            INSERT INTO file_placements SELECT item_key, folder_id, placed FROM file_placements_legacy;
            DROP TABLE file_placements_legacy;
          ` });
        }
        await executeDdl({ kernel, ddl: 'CREATE INDEX IF NOT EXISTS file_placements_folder ON file_placements(folder_id);' });
      },
    },
  ] }, { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}
