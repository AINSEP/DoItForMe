import type { ImportedSkill } from '../skills/package.ts';
import type { TrashStorage } from '../ports.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { InstalledPackage } from '@difm/contracts';
import type { PluginServerRecord } from './bundled-stdio.ts';
import { retiredAgentPluginId } from './retired.ts';

export type PluginRecord = Omit<InstalledPackage, 'mcpServers'> & {
  root: string; digest?: string; importedSkill?: ImportedSkill; mcpServers: readonly PluginServerRecord[]; uiFiles?: Record<string, string>; reviewedPages?: Record<string, string>;
};
type Row = { payload: string; enabled: number };

function decode({ row }: { row: Row }): PluginRecord {
  return { ...JSON.parse(row.payload) as Omit<PluginRecord, 'enabled'>, enabled: row.enabled === 1 };
}

export function createPluginRegistry({ db, trash }: { db: DatabaseSync; trash: TrashStorage }) {
  trash.initialize(db);
  db.exec(`CREATE TABLE IF NOT EXISTS plugin_installs (
    id TEXT PRIMARY KEY, payload TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1))
  ) STRICT`);
  const list = db.prepare(`SELECT payload, enabled FROM plugin_installs WHERE id <> ? AND ${trash.live('plugin', 'plugin_installs.id')} ORDER BY rowid`);
  const select = db.prepare(`SELECT payload, enabled FROM plugin_installs WHERE id = ? AND id <> ? AND ${trash.live('plugin', 'plugin_installs.id')}`);
  const insert = db.prepare(`INSERT INTO plugin_installs (id, payload, enabled) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET payload = excluded.payload`);
  db.exec('CREATE TABLE IF NOT EXISTS trash_plugin_cleanup (id TEXT PRIMARY KEY, family TEXT NOT NULL) STRICT');
  const reserved = db.prepare(`SELECT 1 FROM plugin_installs WHERE id = ? AND NOT (${trash.live('plugin', 'plugin_installs.id')})
    UNION ALL SELECT 1 FROM trash_plugin_cleanup WHERE id = ?`);
  const toggle = db.prepare('UPDATE plugin_installs SET enabled = ? WHERE id = ? AND enabled <> ?');
  const enablement = new Map<string, number>();
  return {
    list: () => (list.all(retiredAgentPluginId) as Row[]).map((row) => decode({ row })),
    get: ({ id }: { id: string }) => {
      const row = select.get(id, retiredAgentPluginId) as Row | undefined;
      return row && decode({ row });
    },
    reserved: ({ id }: { id: string }) => Boolean(reserved.get(id, id)),
    publish: (record: Omit<PluginRecord, 'enabled'>, { enabledOnInstall = false } = {}) => {
      insert.run(record.id, JSON.stringify(record), Number(enabledOnInstall));
    },
    enablementRevision: ({ id }: { id: string }) => enablement.get(id),
    toggle: ({ id, enabled }: { id: string; enabled: boolean }) => {
      if (toggle.run(Number(enabled), id, Number(enabled)).changes) enablement.set(id, (enablement.get(id) ?? 0) + 1);
    },
  };
}
export type PluginRegistry = ReturnType<typeof createPluginRegistry>;
