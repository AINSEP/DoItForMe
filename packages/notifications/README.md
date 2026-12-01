# @difm/notifications

Records a notification event once and queues a delivery independently for each registered channel. Each delivery tracks its status and attempt count. Inbox reads and unread counts come from those persisted records. The host supplies trigger preferences, a local wall clock for quiet hours, and a policy for deciding whether a queued event is still eligible.

Import the service and ports from `@difm/notifications`. The optional `@difm/notifications/sqlite` adapter borrows the host's SQLite handle. The host applies `migrateNotifications` and controls when to drain. Stable event IDs make enqueue idempotent. The SQLite insert can join a caller's existing transaction so the event and its source outcome commit together.

The service uses the published Jini fenced outbox worker. The channel returns a dispatch result for each attempt. Confirmed no-effect outcomes use bounded automatic retry, and a recorded failure can be explicitly retried with the same delivery ID. A timed-out or interrupted dispatch stays uncertain. A transport with reconciliation would need to supply evidence before any retry of that delivery. Quiet hours defer native delivery and leave inbox entries available.

## Moving to Jini

Replace the SQLite handle binding with a fenced adapter over Jini's storage kernel and migration ledger. Keep notification events, delivery state, and preferences in host-owned storage, with scope and recipient identity added to the delivery key for multi-user hosts. Keep application event mappings, navigation, and OS or vendor transports in host adapters. The published `@jini-ai/infra/events/outbox` worker already owns backoff and dispatch fencing.
