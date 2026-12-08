# Refactor finish · Wave 1B extraction (M1–M6), 2026-12-08

Every job reads:
- `AGENTS.md`;
- `development/refactor-finish-plan-2026-12-07.md` (§2, its own row in the table, and its Appendix A rows);
- `development/codex-jobs/refactor-finish-approval-1208.md`;
- `development/refactor-finish-m0-report-2026-12-08.md` (the "Seams for Wave 1B" section names the seam each job uses).

Each job is dispatched as its own Codex task, with a prompt naming which section below it runs.

**Base:** `codex/refactor` at **4d1e4212** (M0 has landed). **Push only to your own branch,** `codex/rf-<job>` (e.g. `codex/rf-m1`). Never push to `codex/refactor` or `main`; the coordinator merges branches in order.

**Shared paths you must not commit:**
- guard snapshots (`development/quality/*`);
- `pnpm-lock.yaml`, root and app `package.json`, `tsconfig*`;
- Vite/build config;
- `main/composition/index.ts`, the composition manifest and slots;
- `development/parity/*`;
- central contract barrels.

If your move needs a change in one of them, write the exact diff into your report under "Serial-lease changes for the coordinator". Your branch may then fail gates only because that diff is missing. Say so plainly, and show that it passes with the diff applied locally (but don't commit it).

**Evidence:**
- `pnpm run gates` and `pnpm run guards:fixtures`, green with your lease diff applied;
- before/after guard counts (each may only go down);
- the changed-path manifest;
- channel and command deltas (expected: none);
- risks.

Write the report to `development/refactor-finish-<job>-report-2026-12-08.md`.

**Rules:** don't run tests, evals, journeys, Vitest or Playwright. No Jini edits, no OpenCode, no keychain or safeStorage, never port 5176. Demo flows come first: call out any change to the Calendar plugin, chat dispatch, approvals or the registry. If Codex credits run low, push what is green and say where you stopped.

## M1 · Files and Library
The plan's M1 row and Appendix A M1: `features/library-media/**`, `main/composition/{slices/library-media,bridges/library-*}`, Files composition and its public Files port. Use M0's `@difm/contracts/files`, `bindFilesActions` and `pageContextMarks`.

## M2 · Tasks
The plan's M2 row and Appendix A M2: `features/tasks/**`, `main/composition/{slices/tasks,bridges/tasks-*}`, `renderer/composition/tasks.tsx`. Keep the two frozen-path forwarding leaves (first-call `pageEntity`, page-check `isTaskBinding`/`resolveNodeDisplay`) as logic-free re-exports.

## M3 · Documents, Notes/Office and Views
The plan's M3 row and Appendix A M3: `features/{documents,notes-office,views-design}/**`, the named main slices/bridges and renderer composition modules. Never touch the 13 frozen canvas files.

## M4 · Calendar plugin and Meetings
The plan's M4 row and Appendix A M4: `plugins/agent/{difm-calendar,meetings}/**`, `main/composition/slices/{calendar,meeting}.ts` and the renderer calendar/meeting seam. **Demo-critical:** the Calendar must stay optional in both hosts, and stored event times, edit, delete and restore must not change. The Google Calendar plugin stays separate and untouched.

## M5 · Chat, Extensions and agent plugins
The plan's M5 row and Appendix A M5: `features/{chat,extensions}/**`, `plugins/agent/{ainsep,browser-tab,computer-use,codex,fast-api}/**`, and the named chat/extensions binders. Don't move a cycle group across a package boundary; C1 cuts it later.

## M6 · Admin, Messaging/Notify and Vault
The plan's M6 row and Appendix A M6: `features/{admin,messaging-notify,secrets-vault}/**`, the named slices/bridges and renderer bindings. No keychain or safeStorage.
