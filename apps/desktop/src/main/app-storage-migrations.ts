import { migrateJiniRoutines } from '@jini-ai/daemon/routines/sqlite';
import { migrateScheduleBrowser } from './schedule-browser-migration.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { SqliteClient } from '@jini-ai/core/contracts/storage';
import { sqliteHasColumn, sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';
import { migrateNotifications } from './composition/bridges/messaging-resources.ts';
import { migratePluginAudit, migrateSkillGroups } from './composition/bridges/extensions-adapters.ts';
import { migrateGoals, migrateTaskEventLinks } from './composition/bridges/goals-storage.ts';
import { prepareDesktopFilesStorage } from './composition/bridges/library-files-storage.ts';
import { sqliteClient } from './sqlite-client.ts';
import { migrateSlideSlugs } from './slide-slug-migration.ts';

type Column = { table: string; column: string; ddl: string };
type Migration = { id: string; checksum: string; ddl: string; missingColumns?: readonly Column[] };

function schemaStep(client: SqliteClient, { id, checksum, ddl, missingColumns = [] }: Migration) {
  // Pin the exact SQL and its legacy column probes. Add a new step for future changes.
  if (sourceChecksum({ text: JSON.stringify([ddl, missingColumns]) }) !== checksum) {
    throw new Error(`App storage migration ${id} changed after its checksum was pinned. Add a new migration step.`);
  }
  return {
    id, checksum,
    up: async (kernel: Parameters<typeof executeDdl>[0]['kernel']) => {
      await executeDdl({ kernel, ddl });
      for (const { table, column, ddl: alter } of missingColumns) {
        if (!sqliteHasColumn({ client, table, column })) await executeDdl({ kernel, ddl: alter });
      }
    },
  };
}

/** Steps 0001–0003: settings, saved charts and tool activity. Append new steps to the last list only. */
function earlySteps(client: SqliteClient) {
  return [
    schemaStep(client, {
      id: '0001_app_values',
      checksum: '8cb2d9607efd93246a618e82702702a6484cbf4f50cea186ee9645b07556240f',
      ddl: `CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
        CREATE TABLE IF NOT EXISTS navigation (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;`,
    }),
    schemaStep(client, {
      id: '0002_saved_charts',
      checksum: '353feca1b144956c40c9e92243ec634e49135b7785cc07cddb6c0d2c020cc60d',
      ddl: `CREATE TABLE IF NOT EXISTS saved_visualizations (
        id TEXT PRIMARY KEY, spec TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        trashed_at INTEGER, view_id TEXT
      ) STRICT;`,
      missingColumns: [
        { table: 'saved_visualizations', column: 'trashed_at', ddl: 'ALTER TABLE saved_visualizations ADD COLUMN trashed_at INTEGER' },
        { table: 'saved_visualizations', column: 'view_id', ddl: 'ALTER TABLE saved_visualizations ADD COLUMN view_id TEXT' },
      ],
    }),
    schemaStep(client, {
      id: '0003_tool_activity',
      checksum: '58f466492827c88366837da29058bb086310d6509107a1dd5169720452369850',
      ddl: `CREATE TABLE IF NOT EXISTS tool_attempts (
        seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, at TEXT NOT NULL,
        run_id TEXT NOT NULL, principal TEXT NOT NULL, agent TEXT NOT NULL, tool TEXT NOT NULL,
        source TEXT NOT NULL, risk TEXT NOT NULL, approval TEXT NOT NULL, outcome TEXT NOT NULL,
        digest TEXT NOT NULL, duration_ms INTEGER
      ) STRICT;
      CREATE INDEX IF NOT EXISTS tool_attempts_run ON tool_attempts(run_id, source);`,
      missingColumns: [
        { table: 'tool_attempts', column: 'login_site', ddl: 'ALTER TABLE tool_attempts ADD COLUMN login_site TEXT' },
        { table: 'tool_attempts', column: 'login_username', ddl: 'ALTER TABLE tool_attempts ADD COLUMN login_username TEXT' },
      ],
    }),
  ];
}

/** Steps 0004 onward, in ledger order. */
function laterSteps(client: SqliteClient) {
  return [
    schemaStep(client, {
      id: '0004_mcp_oauth_vault',
      checksum: 'a654e003884c103d0c446e47a8a30bd6833e4ccb336963a0238335c436cbf7b9',
      ddl: `CREATE TABLE IF NOT EXISTS mcp_oauth_vault (
        binding TEXT PRIMARY KEY, envelope TEXT NOT NULL, revision INTEGER NOT NULL CHECK (revision > 0)
      ) STRICT;`,
    }),
    schemaStep(client, {
      id: '0005_playground_canvas',
      checksum: '69ec68efb87f197d62eaf4b665731017e7a34ce4f688f49e8bdf06ca20aab19d',
      ddl: `CREATE TABLE IF NOT EXISTS playground_canvas (
        id TEXT PRIMARY KEY, spec TEXT NOT NULL, saved_id TEXT,
        x INTEGER NOT NULL, y INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()), removed_at INTEGER
      ) STRICT;`,
      missingColumns: [
        { table: 'saved_visualizations', column: 'name', ddl: 'ALTER TABLE saved_visualizations ADD COLUMN name TEXT' },
        { table: 'saved_visualizations', column: 'description', ddl: 'ALTER TABLE saved_visualizations ADD COLUMN description TEXT' },
        { table: 'saved_visualizations', column: 'notes', ddl: 'ALTER TABLE saved_visualizations ADD COLUMN notes TEXT' },
      ],
    }),
    schemaStep(client, {
      id: '0006_download_receipts',
      checksum: '9bb838750e9fa6c88ab02769efb73ad7e0549a2761721e876fd42e6aa1b5e246',
      ddl: `CREATE TABLE IF NOT EXISTS download_receipts (
        id TEXT NOT NULL PRIMARY KEY, path TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL,
        size INTEGER NOT NULL CHECK (size >= 0), sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
        source TEXT NOT NULL CHECK (source IN ('browser', 'export')), completed_at INTEGER NOT NULL
      ) STRICT;`,
    }),
    schemaStep(client, {
      id: '0007_message_drafts',
      checksum: '735340a68f77e97800460e2aee23e893af730073a102ec19f2c0f00f11350135',
      ddl: `CREATE TABLE IF NOT EXISTS message_drafts (
        id TEXT NOT NULL PRIMARY KEY, channel TEXT NOT NULL, pairing_id TEXT NOT NULL, text TEXT NOT NULL, files TEXT NOT NULL,
        revision INTEGER NOT NULL CHECK (revision > 0),
        state TEXT NOT NULL CHECK (state IN ('draft', 'sending', 'sent', 'unknown', 'cancelled')),
        unsure INTEGER NOT NULL CHECK (unsure IN (0, 1)), updated_at INTEGER NOT NULL
      ) STRICT;`,
    }),
  ];
}

/** What a person allowed for each schedule. */
function scheduleSteps(client: SqliteClient) {
  return [
    schemaStep(client, {
      id: '0009_schedule_approvals',
      checksum: '8b3e8d1d3d1b9c9f08b622060335f6560c28151a2f7d88cd992b6b6aa5b9bd76',
      ddl: `CREATE TABLE IF NOT EXISTS scheduler_approvals (
        id TEXT PRIMARY KEY, schedule_id TEXT NOT NULL, identity TEXT NOT NULL, tool_id TEXT NOT NULL, title TEXT NOT NULL,
        rows TEXT NOT NULL, spends INTEGER NOT NULL, asked_at INTEGER NOT NULL, asked_input TEXT NOT NULL,
        approved_input TEXT, approved_rows TEXT, max_calls INTEGER, UNIQUE (schedule_id, identity)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS scheduler_approval_settings (schedule_id TEXT PRIMARY KEY, allow_content_changes INTEGER NOT NULL) STRICT;`,
    }),
    schemaStep(client, {
      id: '0010_schedule_limits',
      checksum: '08cd39aa5b6a1b61b14f0993e77d361c220f163c7e6a5ec041ffeef39446a89c',
      ddl: `CREATE TABLE scheduler_limits (schedule_id TEXT PRIMARY KEY, currency TEXT NOT NULL, cap_micros INTEGER NOT NULL) STRICT;`,
    }),
  ];
}

function auditSteps(client: SqliteClient) {
  return [
    schemaStep(client, {
      id: '0008_audit_retention',
      checksum: '06d97ad77ea96a1b6e30cdab8083a1ac3a375facd92f83792b9e96388bf1f1c2',
      ddl: `CREATE TABLE IF NOT EXISTS command_operations (
        id TEXT PRIMARY KEY, command TEXT NOT NULL, actor TEXT NOT NULL, scope TEXT NOT NULL,
        turn TEXT NOT NULL, risk TEXT NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL,
        approval_decision TEXT, retained_from INTEGER
      ) STRICT;`,
      missingColumns: [
        { table: 'command_operations', column: 'approval_decision', ddl: 'ALTER TABLE command_operations ADD COLUMN approval_decision TEXT' },
        { table: 'command_operations', column: 'retained_from', ddl: 'ALTER TABLE command_operations ADD COLUMN retained_from INTEGER' },
        { table: 'tool_attempts', column: 'retained_from', ddl: 'ALTER TABLE tool_attempts ADD COLUMN retained_from INTEGER' },
      ],
    }),
  ];
}

export async function migrateAppStorage({ db, file }: { db: DatabaseSync; file: string }) {
  const client = sqliteClient({ db, file });
  // Borrow the host connection. No caller can use these stores until the migration resolves.
  await migrateJiniRoutines({ kernel: sqliteKernel({ source: client }),
    runMigrations: (kernel, steps, { ledgerTable, historyCheck }) => migrate({ kernel, steps: [...steps], ledgerTable },
      { appName: 'Do It For Me', atomicity: 'batch', historyCheck }) });
  return migrate({ kernel: sqliteKernel({ source: client }), ledgerTable: 'difm_app_storage_migrations',
    steps: [...earlySteps(client), ...laterSteps(client), ...auditSteps(client), ...scheduleSteps(client)] }, { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}

/** Startup owns the connection until the migrations succeed. */
export async function initializeAppStorage({ db, file, report }: {
  db: DatabaseSync; file: string; report?: (failure: { operation: string; error: unknown }) => void;
}) {
  const kernel = () => sqliteKernel({ source: sqliteClient({ db, file }) });
  const steps: [operation: string, run: () => Promise<unknown>][] = [
    ['storage.app.migrate', async () => {
      await migrateAppStorage({ db, file });
      await migrateScheduleBrowser({ db, file });
      await migrateSlideSlugs({ db, file });
      await migrateSkillGroups({ kernel: kernel() });
      await migratePluginAudit({ kernel: kernel() });
    }],
    ['storage.files.migrate', async () => prepareDesktopFilesStorage({ db, file })],
    ['storage.goals.migrate', async () => migrateGoals({ kernel: kernel() })],
    ['storage.eventLinks.migrate', async () => migrateTaskEventLinks({ kernel: kernel() })],
    ['storage.notifications.migrate', async () => migrateNotifications({ db, kernel: kernel() })],
  ];
  for (const [operation, run] of steps) {
    try { await run(); }
    catch (error) {
      report?.({ operation, error });
      db.close();
      throw error;
    }
  }
}
