import type { DatabaseSync } from 'node:sqlite';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';
import { migrateScheduler } from '@difm/scheduler/sqlite';
import { sqliteClient } from './sqlite-client.ts';

function browserSteps() {
  // Schedule saves, restores and legacy upgrades all replace the JSON input. Derive
  // the column so none of those paths can leave a stale Full grant behind.
  const ddl = `ALTER TABLE scheduler_schedules ADD COLUMN browser_access TEXT
  GENERATED ALWAYS AS (CASE WHEN json_extract(input, '$.job.handler') = 'run-prompt'
    THEN coalesce(json_extract(input, '$.job.input.browserAccess'), 'read-only')
    ELSE 'none' END) VIRTUAL NOT NULL CHECK (browser_access IN ('read-only', 'full', 'none'))`;
  const checksum = 'f25479695db6cc4e66bcb240837fe971722886d1cbaec477d817aa65d062112a';
  if (sourceChecksum({ text: ddl }) !== checksum) throw new Error('Schedule browser migration checksum changed.');
  return [{ id: '0001_browser_access', checksum, up: async (kernel: Parameters<typeof executeDdl>[0]['kernel']) => {
    await executeDdl({ kernel, ddl });
  } }];
}

export function migrateScheduleBrowser({ db, file }: { db: DatabaseSync; file: string }) {
  migrateScheduler({ db });
  const kernel = sqliteKernel({ source: sqliteClient({ db, file }) });
  return migrate({ kernel, ledgerTable: 'difm_schedule_migrations', steps: [...browserSteps()] },
    { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}
