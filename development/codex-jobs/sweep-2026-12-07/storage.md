# Storage and data-migration review: bc7baabc..4c94a688

Scope: the storage job (f05422d6, 5bb0c10a, ccf6c7b4) and W4a (b41befd5, f0e7550d, cd4b53e3, 51343d35, 4c94a688). I read code and git history only. Nothing was run.

Totals: critical 0, high 0, medium 1, low 2. There are 5 more items under Unverified suspicions.

## Findings

### M1 (medium): a downgrade followed by a re-upgrade silently loses notification deliveries
- File: packages/notifications/src/migration.ts:59-67 (step `0004_legacy_deliveries`)
- Commit: f0e7550d
- Scenario:
  1. The user runs the W4a build. Step 0004 copies `notifications_outbox`, then `DROP`s it, and the ledger records 0004.
  2. The user goes back to an older build. Its `migrateNotifications` (f0e7550d^:packages/notifications/src/migration.ts) runs `CREATE TABLE IF NOT EXISTS notifications_outbox` and queues new deliveries there. Any rows still in `notifications_fenced_outbox` are ignored by the old build.
  3. The user upgrades again. `historyCheck: 'ordered-prefix'` sees that 0004 is already applied, so nothing copies the deliveries queued in step 2. They are never sent and never shown as failed, and the stale `notifications_outbox` table stays in the file for good.
- Fix: move the legacy copy out of the one-shot ledger step. Run it on every startup in the same transaction whenever `notifications_outbox` exists, skipping ids that are already present with `INSERT ... ON CONFLICT DO NOTHING`. Another option is to rename the old table instead of dropping it, so a rollback keeps the data.

### L1 (low): one orphaned legacy delivery row blocks the app from starting
- Files: packages/notifications/src/migration.ts:16-29 (`LEFT JOIN notifications_events`, `JSON.parse(row.event)`, `insert.run(... row.event ...)`) and apps/desktop/src/main/app-storage-migrations.ts:84-88
- Commit: f0e7550d
- Scenario:
  1. A `notifications_outbox` row has an `event_id` with no matching `notifications_events` row. This can happen if the row was written on a connection without `foreign_keys=ON`, or through a backup/restore path.
  2. The `LEFT JOIN` returns `event = NULL`. `JSON.parse(null)` returns `null`, and the INSERT then puts NULL into `event_json NOT NULL`, which throws.
  3. The batch migration rolls back, and `initializeAppStorage` reports the error, closes the db and rethrows.
  4. Every launch fails the same way, and the user cannot fix it from inside the app.
- Likelihood is low: the old schema had `ON DELETE CASCADE` with `foreign_keys=ON`, and I found no code that deletes events. But the outcome is a bricked app.
- Fix: copy with an INNER JOIN, or skip or dead-letter rows whose event is missing or does not parse, and log a count. Do not fail the whole batch over one row.

### L2 (low): if the outbox worker thread dies, delivery stops until the app restarts
- File: apps/desktop/src/main/composition/bridges/notification-outbox.ts (the worker `error`/`exit` handlers set a permanent `failure`)
- Commit: f0e7550d
- Scenario:
  1. The worker hits an uncaught error, such as a native SQLite error or a bad message, or it exits.
  2. Every later `claimReady`, `recoverExpired`, `beginDispatch` and `complete` call rejects.
  3. Pending notifications pile up, and each drain only reports a failure. Nothing respawns the worker, so no notification goes out until the next app launch. Before W4a the outbox ran in-process and had no such single point of failure.
- Fix: respawn the worker with backoff on `exit`/`error`, and clear `failure`. Pending rows recover on their own because leases expire.

## Checked and OK
- The 18 transaction conversions in f05422d6 match the old code: same modes (immediate, deferred or savepoint), rollback on throw, and thenables rejected. Nested savepoints reuse the name `difm_transaction`, which SQLite resolves to the innermost one, so that is correct.
- App Values, Saved Charts and Tool Activity moved into the `difm_app_storage_migrations` ledger with `IF NOT EXISTS` plus missing-column probes, so older databases at any of the previous shapes upgrade without loss. Batch atomicity holds because SQLite DDL is transactional.
- `0004_mcp_oauth_vault` creates exactly the DDL that was removed from packages/mcp-oauth/src/adapters/sqlite.ts. The vault still uses AAD-sealed envelopes with a revision compare-and-swap. There is no OS keychain or safeStorage use anywhere in the range.
- Outbox copy mapping:
  - `channel` maps to `scope`, and `event_id` maps to `idempotency_key`. The old `UNIQUE(event_id, channel)` maps to `UNIQUE(scope, idempotency_key)`.
  - Every old status value is allowed by the new CHECK.
  - The attempt split is per-cycle `attempts` plus `attempts_before_retry`, and the UI shows the sum, which matches the old count.
  - Millisecond timestamps become ISO strings.
  - Rows with `uncertain` status get `unresolved_attempt` set.
  - The copy runs on the same connection, inside the kernel's batch transaction, so a crash mid-migration rolls back cleanly.
- The old notifications schema had no ledger, so the new ledger starts empty and there is no checksum clash on first upgrade.
- No SQL injection: all table names are constants, and Jini validates the outbox identifier.
- Double delivery: claims, begins and completes go through Jini's fenced `#mutate` in owned transactions. A stale claim token cannot complete a row.

## Unverified suspicions
1. `recoverScheduleDeliveries` race (apps/desktop/src/main/composition/bridges/tasks-notifications.ts:29-37, 40). It runs on the main connection when the schedule service is created and resets `leased`/`dispatching` rows to `pending`/`uncertain`. Its comment says "the profile lease guarantees the previous process cannot still be sending", but the worker thread in this same process may already have claimed rows. If the pump wakes before `bindScheduleDelivery`, a message already sent could be marked `uncertain`. The fence prevents a double send. I did not confirm the startup order.
2. Lock contention. app.db uses a rollback journal, not WAL, and now has a second writer: the worker's own `DatabaseSync`, with `timeout: 5000` and no `foreign_keys` pragma. A main-thread `BEGIN IMMEDIATE` can block the Electron main thread for up to 5 s while the worker holds the write lock, and a deferred read-then-write can get SQLITE_BUSY at once. This cannot deadlock because the two run on separate threads. The worker connection also does not enforce foreign keys; the outbox has none today.
3. `packages/storage/transaction.mjs:13` rolls back only when the db object exposes `isTransaction` or `inTransaction`. A future wrapper without either would leave a failed transaction open. Every current wrapper (`sqliteClient` getter, test fixtures) exposes one.
4. Steps 0002 and 0003 take their checksums from Jini-generated DDL via `sourceChecksum`. If a later `@jini-ai/infra` release changes that DDL text, `MigrationChecksumError` would block startup for every existing profile. This depends on Jini's compatibility policy, which I did not check.
5. Retry from `denied`/`failed` (tasks-notifications.ts:51-55) leaves `unresolved_attempt` as it is. This is probably harmless, because only `uncertain` rows read it.
