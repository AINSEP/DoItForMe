import type { DatabaseSync } from 'node:sqlite';
import { withSyncSqliteTransaction } from '@jini-ai/db/kernel/sqlite';
import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';
import { outboxRequestDigest } from '@jini-ai/infra/events/outbox';
import { createNotificationMigrations, notificationOutboxTable } from '@jini-ai/infra/notifications';

const epoch = '1970-01-01T00:00:00.000Z';

type Kernel = Parameters<typeof executeDdl>[0]['kernel'];
type OldDelivery = {
  id: string; channel: string; event: string; eventId: string; status: string; attempts: number;
  attemptsBeforeRetry: number; nextAt: number; claimToken: string | null; leaseExpiresAt: number | null;
};

function hasLegacyOutbox(db: DatabaseSync) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'notifications_outbox' AND type = 'table'").get());
}

function copyLegacyDeliveries(db: DatabaseSync) {
  const legacy = db.prepare(`SELECT d.id, d.channel, d.event_id AS eventId, e.event, d.status, d.attempts,
    d.attempts_at_retry AS attemptsBeforeRetry, d.next_at AS nextAt, d.claim_token AS claimToken,
    d.lease_expires_at AS leaseExpiresAt
    FROM notifications_outbox d JOIN notifications_events e ON e.id = d.event_id`);
  const insert = db.prepare(`INSERT INTO ${notificationOutboxTable}
    (id, scope, idempotency_key, request_digest, event_json, status, attempts, attempts_before_retry,
     claim_token, lease_expires_at, next_attempt_at, unresolved_attempt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`);
  for (const row of legacy.iterate() as Iterable<OldDelivery>) {
    const attempts = row.attempts - row.attemptsBeforeRetry;
    const digest = outboxRequestDigest({ request: JSON.parse(row.event) as unknown });
    insert.run(row.id, row.channel, row.eventId, digest, row.event, row.status, attempts, row.attemptsBeforeRetry,
      row.claimToken ?? '', row.leaseExpiresAt === null ? epoch : new Date(row.leaseExpiresAt).toISOString(),
      new Date(row.nextAt).toISOString(), row.status === 'uncertain' ? attempts : null);
  }
}

// Saved profiles recorded these two ids. Jini's inbox step has another checksum and no legacy adoption,
// so they stay here; a changed id or checksum would stop the database from opening.
function inboxSteps() {
  return [{
    id: '0001_inbox',
    checksum: 'b2b345544664b3b1b7f00b17bccf2b16b110cd32660af8939745adb7afd3fa98',
    up: (kernel: Kernel) => executeDdl({ kernel, ddl: `
      CREATE TABLE IF NOT EXISTS notifications_events (
        id TEXT PRIMARY KEY,
        event TEXT NOT NULL CHECK (json_valid(event)),
        at INTEGER NOT NULL,
        read_at INTEGER
      ) STRICT;
      CREATE INDEX IF NOT EXISTS notifications_recent ON notifications_events(at DESC, id DESC);
      CREATE INDEX IF NOT EXISTS notifications_unread ON notifications_events(id) WHERE read_at IS NULL;
      UPDATE notifications_events SET event = json_set(event, '$.severity', 'normal')
        WHERE json_type(event, '$.severity') IS NULL;
      CREATE INDEX IF NOT EXISTS notifications_urgent ON notifications_events(json_extract(event, '$.severity'), at DESC, id DESC)
        WHERE read_at IS NULL AND json_extract(event, '$.severity') IN ('critical', 'high');
      CREATE TABLE IF NOT EXISTS notifications_preferences (
        slot INTEGER PRIMARY KEY CHECK (slot = 1),
        value TEXT NOT NULL CHECK (json_valid(value))
      ) STRICT;` }),
  }];
}

function legacyDeliverySteps(db: DatabaseSync) {
  return [{
    id: '0004_legacy_deliveries',
    checksum: '73f6f7bd426710c1935008ecf9b4e4b6a6fed556173645c12b1fd75aea2ff363',
    up: async (kernel: Kernel) => {
      await executeDdl({ kernel, ddl: `ALTER TABLE ${notificationOutboxTable} ADD COLUMN attempts_before_retry INTEGER NOT NULL DEFAULT 0;` });
      if (hasLegacyOutbox(db)) {
        copyLegacyDeliveries(db);
        await executeDdl({ kernel, ddl: 'DROP TABLE notifications_outbox;' });
      }
    },
  }];
}

export async function migrateNotifications({ db, kernel }: { db: DatabaseSync; kernel: Kernel }) {
  const fenced = createNotificationMigrations({ executeDdl, sourceChecksum })
    .filter(({ id }) => id === '0002_fenced_outbox' || id === '0003_fenced_uncertainty');
  await migrate({ kernel, ledgerTable: 'difm_notifications_migrations', steps: [...inboxSteps(), ...fenced, ...legacyDeliverySteps(db)] },
    { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
  // An older build can recreate the table after 0004 is already in the ledger.
  if (hasLegacyOutbox(db)) withSyncSqliteTransaction({ db, work: () => {
    copyLegacyDeliveries(db);
    // Leave the old schema available if the user downgrades again. No unledgered DDL is needed.
    db.prepare('DELETE FROM notifications_outbox').run();
  } }, { mode: 'savepoint' });
}
