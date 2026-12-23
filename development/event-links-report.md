# Event links verification

The draft targets main and starts from the requested integration branch. The base already had the messaging webhook and the desktop vault. It had no event-link receiver, recording tables, inlet, or settings panel.

| Part | Implementation |
|---|---|
| Receiver | `features/tasks/src/core/event-links/receiver.ts` verifies through the task signing adapter before decoding UTF-8 or mapping saved fields. GitHub duplicate identity is the body SHA-256 scoped to the saved link. |
| Recording | `features/tasks/src/adapters/event-links/migration.ts` adds the task-owned schema. `events.ts` records with conflict handling and a nested task savepoint, supports retry and dismiss, and removes handled records older than 90 days on receipt. |
| Transport | `apps/desktop/src/main/composition/transport/loopback-webhook.ts` owns the shared bounded listener using Jini HTTP Kit. The messaging feature retains its protocol handling in `messaging-webhook.ts`. Task admission and rate budgets live in `features/tasks/src/adapters/event-links/webhook.ts`. |
| Secrets and outside content | `apps/desktop/src/main/composition/bridges/vault-event-links.ts` stores current and overlapping secrets in the encrypted desktop vault. `features/tasks/src/adapters/event-links/source.ts` projects incoming fields under the Jini untrusted-content notice in assistant task context. The task details show provenance and labels as text. |
| Interface and commands | `features/tasks/src/react/schedule/EventLinksPanel.tsx` mounts on Scheduled Jobs. `features/tasks/src/tools/event-links.ts` registers settings commands, including revision-bound approval for create, resume, replace and delete. A dedicated native renderer channel claims each secret once. |

## Verification

- `npm exec --offline --yes --package=pnpm@10.33.2 -- pnpm install --frozen-lockfile --offline` passed after setup with the pinned client. The ambient pnpm 11 client rejected the base dependency release dates.
- `npm exec --offline --yes --package=pnpm@10.33.2 -- pnpm run build:workspaces` passed.
- `npm exec --offline --yes --package=pnpm@10.33.2 -- pnpm run check:quick` passed Jini, lint and type checking. The main-relative guard flagged two existing rationale changes in the integration branch's eval files. The changed-file guards passed separately against the requested feature base.
- `node --conditions=@difm/source --import tsx --test features/tasks/src/adapters/event-links/receiver.test.ts features/tasks/src/adapters/event-links/events.test.ts apps/desktop/src/main/composition/bridges/vault-event-links.test.ts apps/desktop/src/main/composition/transport/loopback-webhook.test.ts features/messaging-notify/test/messaging.test.mjs` passed 11 tests with an isolated writable temporary directory.
- `node --conditions=@difm/source --import tsx development/scripts/check-route-tool-parity.ts` reported 836 classified routes, IPC actions and dialogs with zero errors.
- `node --conditions=@difm/source --import tsx development/scripts/check-approval-freshness.mts` covered both approval-bearing event link commands.
- `node --import tsx development/scripts/check-transport-contracts.ts` verifies both new channels and the native-only reveal.
- `node development/scripts/check-feature-packages.mjs` stops at the base branch's undeclared `jsdom` import in `features/tasks/src/testing/task-dependency-ui.test.tsx`.
- `node --check development/tool-coverage/behavior-event-links.test.mjs` passed. The live synthetic-engine behavior case was added without running an assistant session.

## Review decisions

The target is a task type because the board and list are two views of that type's tasks. Event labels live in durable task provenance. The listener defaults to port 47791 and accepts a desktop launch override via `DIFM_EVENT_LINK_PORT`. The browser host can manage links, while one-time reveal is available from the native desktop renderer. The user supplies their own tunnel.

Native Electron testing should verify the approval cards, keyboard focus at narrow widths, one-time reveal, an external provider through the user's tunnel, and shutdown during an active request. The focused tests use SQLite, a real encrypted vault and a local HTTP listener with disposable data.
