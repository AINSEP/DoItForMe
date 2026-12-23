# Task dependencies verification

- Data uses an additive prerequisite table with persistent blockers for purged prerequisites. See `features/tasks/src/adapters/tasks/dependencies.ts` and `docs/TASKS-DESIGN.md`.
- Existing task commands set and clear prerequisites, list by readiness and refuse agent starts on waiting tasks. Refusals identify prerequisite IDs so they do not echo entered titles. The owner can use the existing run approval.
- The board uses the existing Jini popover item and tooltip support. Details and editor share the prerequisite field.
- When the final prerequisite becomes done, the activity is written in the completion transaction. Completing it again after reopening can add a second, distinct readiness transition.
- Startup already settled running attempts to interrupted, preserved completed steps and marked pending receipts unknown. The change repairs the busy board status and blocks automatic continuation of interrupted task goals.

## Verification

- `pnpm run build:workspaces` and `pnpm run check:quick` passed with pinned pnpm.
- `node --conditions=@difm/source --import tsx --test features/tasks/src/adapters/tasks/dependencies.test.ts features/tasks/src/adapters/tasks/task-runner.test.ts features/tasks/src/adapters/goals/engine.test.ts` passed.
- `node --check development/tool-coverage/behavior-b.test.mjs` passed. The full behavior fixture was left for CI.
- `node --import tsx development/scripts/check-transport-contracts.ts` passed.
- `node --import tsx --disable-warning=ExperimentalWarning development/scripts/check-playbook-fixtures.mjs` passed with 536 fixture names.
- `pnpm run dev` started the browser host using a throwaway profile. Its renderer bridge created tasks, filtered waiting work, recorded one ready event after completion and cleared a prerequisite. No run started.
- `pnpm exec playwright-core install chromium` failed with HTTP 403 from the download domain. Keyboard navigation, tooltip behavior and narrow layout still need an interactive browser check. Graceful quit and a forced desktop-process exit during a live engine step need a real desktop run.
