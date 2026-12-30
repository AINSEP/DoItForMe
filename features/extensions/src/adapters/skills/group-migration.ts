import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';

type Kernel = Parameters<typeof executeDdl>[0]['kernel'];

const checksum = 'b48dfe3ea4501f1429b2f2250a58a87a84afffa3674a52c23fc02d56f6d5451d';

export function migrateSkillGroups({ kernel }: { kernel: Kernel }) {
  return migrate({ kernel, ledgerTable: 'difm_skill_group_migrations', steps: [{
    id: '0001_skill_groups',
    checksum,
    up: async (target) => {
      const ddl = `CREATE TABLE IF NOT EXISTS skill_groups (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, members_json TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK (revision > 0),
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
    ) STRICT;`;
      if (sourceChecksum({ text: ddl }) !== checksum) throw new Error('Skill group migration checksum changed.');
      await executeDdl({ kernel: target, ddl });
    },
  }] }, { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}
