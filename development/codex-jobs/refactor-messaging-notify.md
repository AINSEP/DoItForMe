# R2 — Messaging and notifications

- Depends on R1c and the Library–Media package pilot. Integrate after Chat and Vault seams, using the agreed Tasks queue port.
- Create `features/messaging-notify` (`@difm/messaging-notify`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{messaging*,notifications*,notification-*.ts,desktop-notification-adapter.ts}` and `renderer/pages/{messaging,notifications}`. Fold feature-specific domain and storage wiring from `packages/{messaging,notifications}` into the feature. Retain only independently reusable delivery/outbox machinery in the horizontal tier.
- Bind typed Zod procedures in app `main/composition/slices/messaging-notify.ts` for IPC and HTTP. Phone execution/history stays in Chat and queue display stays in Tasks. Use app `bridges/` for both, credentials, audio, plugin capabilities and native/browser sinks.
- Preserve outbox format, dedup keys, delivery receipts, idempotency, confirmation and approval, retention/unread, link routing, localization and subscriptions. Do not migrate the outbox or move vendor implementations out of plugins.
- Supply Notifications/Messaging Settings and dashboard contributions through composition and keep native settings actions separate from web links.
- Move owned commands, context and hooks as props, never a hooks Provider. Export delivery/read doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted. No network work at import time or frozen-path changes.
- Done when local/scheduled/remote variants retain their existing behavior and owner and AI use the same command/context paths. Record non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud/owner disposable-channel approval, alerts, navigation and account-only cases in `development/`. Do not push.
- **One registry (Tovu review, playbook §3b):** a feature's "procedures" ARE its `./tools` command catalog, zod-checked. Do not build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, browser HTTP and MCP, so the UI and the AI share the same actions. Only non-command channels (streams, events) are mounted as narrow transport ports.
