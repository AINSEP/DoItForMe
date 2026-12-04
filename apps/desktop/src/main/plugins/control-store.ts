import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import type { controlScope, PluginControlConnection } from '../../contracts/plugin-control.ts';
import { initializeTrash, liveRecord } from '../trash/service.ts';

type Scope = { kind: z.infer<typeof controlScope>; id: string };
type Connection = PluginControlConnection & { revision: number };

export function createPluginControlStore({ db }: { db: DatabaseSync }) {
  initializeTrash(db);
  db.exec(`CREATE TABLE IF NOT EXISTS plugin_control_connections (
    plugin_id TEXT PRIMARY KEY REFERENCES plugin_installs(id) ON DELETE CASCADE,
    secret_id TEXT NOT NULL UNIQUE REFERENCES secrets_vault(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS plugin_control_grants (
    connection_id TEXT NOT NULL REFERENCES plugin_control_connections(secret_id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('collection', 'resource')), target TEXT NOT NULL,
    PRIMARY KEY (connection_id, kind, target)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS plugin_control_approvals (
    connection_id TEXT NOT NULL REFERENCES plugin_control_connections(secret_id) ON DELETE CASCADE,
    target TEXT NOT NULL, PRIMARY KEY (connection_id, target)
  ) STRICT;`);
  const get = db.prepare(`SELECT secret_id AS connectionId, endpoint, revision FROM plugin_control_connections
    JOIN secrets_vault ON secrets_vault.id = secret_id WHERE plugin_id = ? AND ${liveRecord('secret', 'secrets_vault.id')}`);
  const remove = db.prepare('DELETE FROM plugin_control_connections WHERE plugin_id = ?');
  const attach = db.prepare('INSERT INTO plugin_control_connections (plugin_id, secret_id, endpoint) VALUES (?, ?, ?)');
  const users = db.prepare('SELECT plugin_id AS id FROM plugin_control_connections WHERE secret_id = ?');
  const grant = db.prepare('INSERT OR IGNORE INTO plugin_control_grants (connection_id, kind, target) VALUES (?, ?, ?)');
  const revoke = db.prepare('DELETE FROM plugin_control_grants WHERE connection_id = ? AND kind = ? AND target = ?');
  const granted = db.prepare('SELECT 1 FROM plugin_control_grants WHERE connection_id = ? AND kind = ? AND target = ?');
  const approve = db.prepare('INSERT OR IGNORE INTO plugin_control_approvals (connection_id, target) VALUES (?, ?)');
  const approved = db.prepare('SELECT 1 FROM plugin_control_approvals WHERE connection_id = ? AND target = ?');
  return {
    get: (id: string) => get.get(id) as Connection | undefined,
    replace: (id: string, { connectionId, endpoint }: PluginControlConnection) => {
      remove.run(id);
      attach.run(id, connectionId, endpoint);
    },
    users: ({ id }: { id: string }) => users.all(id) as { id: string }[],
    grant: (connectionId: string, scope: Scope, enabled: boolean) => (enabled ? grant : revoke).run(connectionId, scope.kind, scope.id),
    granted: (connectionId: string, scope: Scope) => Boolean(granted.get(connectionId, scope.kind, scope.id)),
    approve: (connectionId: string, target: string) => { approve.run(connectionId, target); },
    approved: (connectionId: string, target: string) => Boolean(approved.get(connectionId, target)),
  };
}

export type PluginControlStore = ReturnType<typeof createPluginControlStore>;
