import type { DatabaseSync } from 'node:sqlite';

export function bindPluginSecretRefs({ db }: { db: DatabaseSync }) {
  db.exec(`CREATE TABLE IF NOT EXISTS plugin_secret_refs (
    plugin_id TEXT NOT NULL REFERENCES plugin_installs(id) ON DELETE CASCADE,
    target TEXT NOT NULL,
    secret_id TEXT NOT NULL REFERENCES secrets_vault(id) ON DELETE CASCADE,
    PRIMARY KEY (plugin_id, target)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS plugin_secret_refs_secret ON plugin_secret_refs(secret_id);`);
  const read = db.prepare('SELECT secret_id AS id FROM plugin_secret_refs WHERE plugin_id = ? AND target = ?');
  const insert = db.prepare('INSERT INTO plugin_secret_refs (plugin_id, target, secret_id) VALUES (?, ?, ?)');
  const replace = db.prepare(`INSERT INTO plugin_secret_refs (plugin_id, target, secret_id) VALUES (?, ?, ?)
    ON CONFLICT(plugin_id, target) DO UPDATE SET secret_id = excluded.secret_id`);
  const remove = db.prepare('DELETE FROM plugin_secret_refs WHERE plugin_id = ? AND target = ?');
  const users = db.prepare('SELECT DISTINCT plugin_id AS id FROM plugin_secret_refs WHERE secret_id = ? ORDER BY plugin_id');
  return {
    get: ({ pluginId, target }: { pluginId: string; target: string }) =>
      (read.get(pluginId, target) as { id: string } | undefined)?.id,
    add: ({ pluginId, target, id }: { pluginId: string; target: string; id: string }) => { insert.run(pluginId, target, id); },
    set: ({ pluginId, target, id }: { pluginId: string; target: string; id: string | null }) => {
      if (id === null) remove.run(pluginId, target);
      else replace.run(pluginId, target, id);
    },
    users: ({ id }: { id: string }) => users.all(id) as { id: string }[],
  };
}

export type PluginSecretRefs = ReturnType<typeof bindPluginSecretRefs>;
