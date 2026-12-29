import type { DatabaseSync } from 'node:sqlite';
import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';

type Kernel = Parameters<typeof executeDdl>[0]['kernel'];

export function migratePluginAudit({ kernel }: { kernel: Kernel }) {
  const checksum = '2248bea99a202f27189bce2dc5caa3e5baa3a5a40b21402aa371c1294a4edde0';
  return migrate({ kernel, ledgerTable: 'difm_command_advisory_migrations', steps: [{
    id: '0001_command_advisories',
    checksum,
    up: async (target) => {
      const ddl = `CREATE TABLE IF NOT EXISTS command_advisories (
    plugin TEXT NOT NULL, run_id TEXT NOT NULL, operation TEXT NOT NULL, findings TEXT NOT NULL, at INTEGER NOT NULL
  ) STRICT`;
      if (sourceChecksum({ text: ddl }) !== checksum) throw new Error('Command advisory migration checksum changed.');
      await executeDdl({ kernel: target, ddl });
    },
  }] }, { appName: 'Command advisories', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}

export function bindPluginAudit(db: DatabaseSync) {
  const log = db.prepare('INSERT INTO command_advisories VALUES (?, ?, ?, ?, ?)');
  return ({ plugin, runId, operation, ids }: { plugin: string; runId: string; operation: string; ids: string[] }) =>
    { log.run(plugin, runId, operation, JSON.stringify(ids), Date.now()); };
}
