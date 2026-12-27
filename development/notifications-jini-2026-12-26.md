# Notifications on Jini (2026-12-26)

`packages/notifications` is replaced by `@jini-ai/infra/notifications` 0.7.57.

## Tables and migration ids, compared

| | App before | Jini `createNotificationMigrations` | Used now |
| --- | --- | --- | --- |
| Inbox and preferences | `0001_inbox`, pinned checksum, `IF NOT EXISTS`, severity backfill | `0001_inbox`, another checksum, plain `CREATE` | app step |
| Fenced outbox | `0002_fenced_outbox`, `0003_fenced_uncertainty` | the same ids and builders | Jini steps |
| Retry column and old outbox | `0004_legacy_deliveries` | `0004_retry_attempts`, column only | app step |

Columns and indexes of the inbox, preferences and outbox tables match. Running Jini's full list on a saved
database would fail the ledger check, so the app keeps its 0001 and 0004 steps (Jini's types say hosts with a
ledger can keep theirs).

`apps/desktop/src/main/notification-storage.test.ts` runs the storage code from main commit `e9958d3` in its own
process: saved rows and reads are unchanged by this build, and that code still opens the database and writes to it.
It needs full git history and skips without it.

## Needs Jini

- `createNotificationMigrations` cannot adopt an existing ledger (0001 checksum, 0004 id) or an old
  `notifications_outbox` table.
- Notification types live only in a Node entry. Contracts may not import it, so it declares the event, entry
  and status shapes; the type check holds them to Jini's.

## What ran

Every step of `ci.yml`, `package-smoke.yml` and `coverage.yml`, on Linux with Node 24: all passed
(1,947 tests in `pnpm test`). Not run: `savant-task.yml` (a paid external dispatch, not a check).

This machine had no build of the pinned Playwright Chromium revision (1255) and installs were off limits, so
the browser tests ran on the preinstalled revision 1243. The clone was shallow; main's history was fetched first.
