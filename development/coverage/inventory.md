# Test script inventory on 2026-12-11

At `386a4552`, 35 of 99 tracked `.test.ts`, `.test.mts` and `.test.mjs` files had no package script. Root `pnpm test` reached 49 through the desktop glob (39), goals (4) and demo regressions (6). The PDF package ran one more. Root `tool-coverage` ran 13 behavior files and the gate through `development/tool-coverage/run.mjs`.

The five plain `.mts` demo regressions also ran under `test:demo-regressions`. Four additional `.test.tsx` files had no script. The coverage command includes all 108 files. This inventory records the routes before adding that command.

| File | Existing script |
| --- | --- |
| `apps/desktop/src/main/ainsep/browser-access.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/ainsep/catalog-approval.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/audio.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/background-browser.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/calendar-time.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/chat-ipc.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/chat-surfaces.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/commands/command-surface.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/commands/examples.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/composition/bridges/tasks-schedules.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/composition/bridges/vault-redaction.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/composition/diagnostics/stall-watchdog.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/composition/diagnostics/traces/trace-store.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/desktop-agent-inventory.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/desktop-agent-runtime.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/desktop-agent-selection.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/desktop-agent-turn-policy.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/desktop-ask-choice.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/desktop-inventory-cache.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/downloads.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/external-writes.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/learning/learning-core.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/learning/learning-service.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/main.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/meeting-shutdown.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/pdf-signing-approval.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/playground-canvas.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/plugin-recipes-contract.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/record-slug.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/route-addresses.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/secrets.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/slide-deck-store.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/slide-slug-migration.test.ts` | Desktop test (root test) |
| `apps/desktop/src/main/view-samples.test.ts` | Desktop test (root test) |
| `apps/desktop/src/renderer/assistant-reload.test.ts` | Desktop test (root test) |
| `apps/desktop/src/renderer/chat-transport.test.ts` | Desktop test (root test) |
| `apps/desktop/src/renderer/examples/examples-content.test.ts` | Desktop test (root test) |
| `apps/desktop/src/renderer/hooks/use-slide-route.test.ts` | Desktop test (root test) |
| `apps/desktop/src/renderer/nav/nav-model.test.ts` | Desktop test (root test) |
| `development/om-lessons/regressions.test.mts` | Unrun |
| `development/om-lessons/state-checks.test.mjs` | Unrun |
| `development/owed-perf/codex-resume.test.mjs` | Unrun |
| `development/owed-perf/dev-restart.test.mjs` | Unrun |
| `development/scripts/browser-control.test.mts` | Unrun |
| `development/scripts/lib/guard-sql-placeholders.test.mjs` | test:demo-regressions |
| `development/scripts/playwright-browser.test.mjs` | Unrun |
| `development/tool-coverage/behavior-a.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior-b.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior-c.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior-command-conformance.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior-d.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior-e.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior-f.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior-g.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior-goals.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior-pdf-pages.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior-redaction.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior-search-ranking.test.mjs` | tool-coverage |
| `development/tool-coverage/behavior.test.mjs` | tool-coverage |
| `development/tool-coverage/gate.test.mjs` | tool-coverage |
| `evals/lib/approval-card.test.mjs` | Unrun |
| `evals/lib/db.test.mjs` | Unrun |
| `evals/lib/efficiency.test.mjs` | test:demo-regressions |
| `evals/lib/invoke-metrics.test.mjs` | test:demo-regressions |
| `evals/lib/outcome-checks.test.mjs` | test:demo-regressions |
| `evals/lib/route-slugs.test.mjs` | test:demo-regressions |
| `evals/lib/scenarios.test.mjs` | Unrun |
| `evals/lib/stress-area-scenarios.test.mjs` | Unrun |
| `evals/lib/trace-causes.test.mjs` | test:demo-regressions |
| `evals/lib/watch-window.test.mjs` | Unrun |
| `features/chat/src/adapters/chat-choice.test.ts` | Unrun |
| `features/chat/src/adapters/chat-owner-plan.test.ts` | Unrun |
| `features/documents/src/testing/PdfFields.test.tsx` | Unrun |
| `features/documents/src/testing/PdfSigningPage.test.tsx` | Unrun |
| `features/documents/src/testing/PdfViewer.test.tsx` | Unrun |
| `features/documents/src/testing/pdf-page-reader.test.ts` | Unrun |
| `features/documents/src/testing/scroll-pages.test.ts` | Unrun |
| `features/documents/src/tools/pdf/signing-autofill.test.ts` | Unrun |
| `features/extensions/src/adapters/external-mcp-connection.test.ts` | Unrun |
| `features/extensions/src/adapters/plugins/bundled-stdio-oauth.test.ts` | Unrun |
| `features/extensions/src/adapters/plugins/review-and-listing.test.ts` | Unrun |
| `features/extensions/src/testing/folder-package.test.ts` | Unrun |
| `features/extensions/src/testing/mcp-failure.test.ts` | Unrun |
| `features/library-media/src/testing/ViewerSheet.test.tsx` | Unrun |
| `features/library-media/src/testing/file-name.test.ts` | Unrun |
| `features/library-media/src/testing/folder-picker.test.ts` | Unrun |
| `features/library-media/src/testing/repository.contract.test.ts` | Unrun |
| `features/messaging-notify/test/messaging.test.mjs` | Unrun |
| `features/secrets-vault/src/testing/key-feedback.test.ts` | Unrun |
| `features/tasks/src/adapters/goals/engine.test.ts` | test:goals |
| `features/tasks/src/adapters/goals/migration.test.ts` | test:goals |
| `features/tasks/src/adapters/goals/store.test.ts` | test:goals |
| `features/tasks/src/adapters/schedule/chat-retention.test.ts` | Unrun |
| `features/tasks/src/adapters/schedule/equivalent.test.ts` | Unrun |
| `features/tasks/src/adapters/schedule/recipes/resolve.test.ts` | Unrun |
| `features/tasks/src/adapters/schedule/recipes/service.test.ts` | Unrun |
| `features/tasks/src/adapters/tasks/tracker.test.ts` | Unrun |
| `features/tasks/src/tools/goals.test.ts` | test:goals |
| `features/tasks/src/tools/recipes.test.ts` | Unrun |
| `packages/pdf/fixtures/pdf.test.mjs` | PDF package test |
| `packages/scheduler/test/cron.test.mjs` | Unrun |
| `packages/scheduler/test/once-prompt.test.mjs` | Unrun |
| `packages/scheduler/test/scheduler.test.mjs` | Unrun |
