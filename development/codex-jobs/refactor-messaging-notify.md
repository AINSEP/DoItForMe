# R2 — Messaging and notifications

- Depends on Waves 0–1 and stable Chat, Vault and Tasks ports. Cut over after the Chat and Vault seams are confirmed.
- Own `main/messaging*`, `main/notifications*`, `main/notification-*.ts`, `desktop-notification-adapter.ts` and `renderer/pages/{messaging,notifications}`.
- Keep telephone run creation/history in Chat and queue display in Tasks. Call them through composition-bound ports, with the existing idempotency and approval path.
- Treat audio, credentials, plugins, outbox sinks and native/browser delivery as injected capabilities. Do not migrate the outbox or move vendor implementations from plugins.
- Preserve `packages/{messaging,notifications}` storage, dedup keys, delivery receipts, notification link routing and publish subscriptions.
- Inject Notification/Messaging Settings through the composition-owned Settings slots, not by editing the Admin or Extensions UI.
- Keep confirmation semantics, user-visible unread/retention behavior, localized text and native settings separate from generic web links.
- Move owned tools and catalogs and add in-memory delivery/read doubles. Do not add network work at import time.
- Done when owner and in-app AI use the same command/context paths, and local/scheduled/remote delivery variants retain their original behavior.
- Mac verification is source/wiring review and only `node --check` where applicable. Cloud/owner scenarios use disposable channels and cover approval, alerts and navigation.
- Report any provider-specific scenario that needs owner accounts. Do not push.
