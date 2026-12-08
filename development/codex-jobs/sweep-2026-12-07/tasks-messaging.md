# Tasks + Messaging/Notifications review (bc7baabc..4c94a688)

Scope: features/tasks, features/messaging-notify, packages/notifications, packages/scheduler, desktop notification code those slices touched. Content changes only.

## Verified findings

### 1. Medium: notification outbox worker death is permanent; no restart or fallback
- Where: apps/desktop/src/main/composition/bridges/notification-outbox.ts:9-16 (the `fail` handler on worker 'error'/'exit' sets a permanent `failure`) and :25 (every later call rejects with that failure). Pump: features/messaging-notify/src/adapters/notifications.ts:46-50 (wake every 4s, errors only reported).
- Introduced by: f0e7550d. The outbox claim/dispatch moved into a `worker_threads` Worker with its own DatabaseSync. The old in-process outbox had no such single point of failure.
- Failure scenario: any uncaught error in the worker, or the worker exiting (for example an unhandled rejection in its async message handler, or an OOM), sets `failure`. After that, every `wake`, record and claim rejects for the rest of the session. No desktop notifications, no messaging-channel notifications and no schedule-delivery notifications go out until the app restarts. Diagnostics also get a new error every 4s.
- Fix: on 'error'/'exit', respawn the worker with backoff and clear `failure`. Pending rows survive in `notifications_fenced_outbox`, so a fresh worker resumes them. Report one health error instead of one per pump tick.

## Unverified suspicions
1. Packaged builds: electron-builder.yml has `asar: true`. The worker loads from `new URL('./notification-outbox-worker.js', import.meta.url)` (notification-outbox.ts:6) and imports `@difm/*` and `@jini-ai/*`. I did not verify that a Worker can resolve these from inside app.asar. If it can't, the worker dies on start and finding 1 applies from launch, so no notifications at all.
2. apps/desktop/src/main/composition/bridges/notification-outbox-worker.ts:28 posts `reply` results with `port.postMessage`. If a result or error is not structured-cloneable, postMessage throws inside an async handler. That causes an unhandled rejection, the worker may exit, and finding 1 is triggered.
3. Migration 0004 `copyLegacyDeliveries` (packages/notifications/src/migration.ts:15-30): an orphan legacy delivery row (event missing) would give `JSON.parse(null)` or violate NOT NULL `event_json`. That would abort the migration, and so startup. This is unlikely, because the old FK cascade with `foreign_keys = ON` should prevent orphans.
4. With claims on another connection in another thread, the main-thread DatabaseSync (busy_timeout 5000) can block the event loop for up to 5s whenever the worker holds the write lock. Before, both ran on one connection, so they never contended.

## Checked and unchanged (no finding)
- **Tasks:** records, service (`record` hook added), core/query (same as the old `filterTaskPage`), transaction (`@difm/storage` transaction, still BEGIN IMMEDIATE), tracker, execution/sqlite (same BEGIN IMMEDIATE/rollback semantics), types (moved to `@difm/contracts`).
- **Tasks run:** schedule/run-prompt; the run IPC (moved to apps/desktop/src/features/tasks-run/main/runner.ts, still parses `taskExecutionInput`); tools/records and tools/references.
- **Action items:** action-sources moved from `desktopNoteTool` to `scopedRecordCommand`. It still requires `chatRun(caller)`, and the registry parses the input.
- **Schedule adapters:** feed-source, feed-watch, feed-fallbacks, upgrades and watch only changed port types and injection. Proposals, equivalent, rss and watch-diff are identical.
- **Schedule UI** (cadence.tsx, editor.tsx; 2c69af3b): timezone is kept for hourly and cron, once mode uses the local zone, weekdays are Sunday-first and match Jini's RecurringSchedulePicker, and submit is disabled when no time is set.
- **Messaging:** core, outbound and service only gained report hooks. The IPC still runs `messagingRequest.parse`.
- **Messaging plugins:** messaging-webhook, messaging-voice, plugin-messaging, vault-messaging, messaging-chat and tasks-messaging are unchanged in logic.
- **message-send:** now the `messaging.send` command. It keeps `chatRun`, the `externalWritesAllowed` check and the exact `approveSend` of channel, account, recipient and text.
- **Messaging settings:** status, pair, unpair and disconnect are no longer uiOnly. This is intentional per the parity entries. The challenge code is still hidden from agents, and disconnect is marked destructive.
- **Notifications:** tasks-notifications SQL and retry accounting are equivalent on the fenced table. Migration 0004 copies the legacy rows and attempts correctly.
- **Registration:** no command is registered twice or left out. Notifications are registered at slices/messaging-notify.ts:43, settings at :76, message tools via chat-commands.ts:54, and the schedule catalog via scheduler-wiring.ts:15.
- **`uiOnly` enforcement:** packages/commands/src/index.ts:202 matches the old `actor !== 'user'` check.
- **Startup order:** the startup race in `recoverScheduleDeliveries` does not happen. bindNotifications and startSchedules run synchronously and `wake` defers to a microtask.
