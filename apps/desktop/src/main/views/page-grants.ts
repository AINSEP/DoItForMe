import type { DatabaseSync } from 'node:sqlite';
import type { PluginPageEntry } from '../../contracts/plugin-ui.ts';

export function bindPageGrants(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS plugin_page_grants (
    contribution TEXT NOT NULL, digest TEXT NOT NULL, permission TEXT NOT NULL,
    PRIMARY KEY (contribution, digest, permission)
  ) STRICT`);
  const has = db.prepare('SELECT 1 FROM plugin_page_grants WHERE contribution = ? AND digest = ? AND permission = ?');
  const clear = db.prepare('DELETE FROM plugin_page_grants WHERE contribution = ?');
  const add = db.prepare('INSERT INTO plugin_page_grants VALUES (?, ?, ?)');
  return {
    allows: (page: { qualifiedId: string; digest?: string; requiresPermissions: string[] }) =>
      Boolean(page.digest) && page.requiresPermissions.every((permission) => Boolean(has.get(page.qualifiedId, page.digest!, permission))),
    set: (page: PluginPageEntry, grant: boolean) => {
      if (!page.digest) throw new Error('The reviewed package digest is unavailable.');
      db.exec('BEGIN IMMEDIATE');
      try {
        clear.run(page.qualifiedId);
        if (grant) for (const permission of page.requiresPermissions) add.run(page.qualifiedId, page.digest, permission);
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
}
export type PluginPageGrants = ReturnType<typeof bindPageGrants>;
