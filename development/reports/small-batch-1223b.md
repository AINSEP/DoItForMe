# Small batch 2026-12-23 (branch fix/small-batch-1223b)

## Part 1: large styled workbooks

Reproduced with generated XLSX files. A styled 850 x 58 workbook opened with every style dropped and no notice. Cause: each cell repeated its whole style inline (about 100 of about 150 characters a cell), so the styled grid passed the 6,000,000 limit and the seed fell back to a plain grid.

Fixed by pointing cells at the workbook's own `styles` table. No change to the saved format, database or limit. The same 850 x 58 file now seeds at about 3.1 million characters, and 1500 x 58 at about 5.5 million.

What still does not fit:

- A plain notice says styles could not be loaded, or that the workbook is too large to save.
- An oversized grid is never sent, and no Retry is offered.
- Unsaved edits stay on screen, and are kept while the app is open if you leave the file and come back. The export menu writes the active tab from the screen as CSV, and the last saved version as XLSX.
- If a newer version was saved meanwhile, the old edits are shown once so they can be downloaded, and are never saved over it.

Limits that remain:

- Unsaved oversized edits are held in memory only. Quitting or reloading the app loses them, with no warning at that moment (the on-screen notice says they are not saved).
- The assistant cannot read unsaved on-screen edits. Its export reads the saved workbook.
- To fit still larger workbooks would need a format or database change: a shorter record of where each cell's file style came from (about 30 characters a cell), compressing the stored grid, or a higher limit.

## Part 2: paste mark

A file-only paste left the mark on. The mark is now withdrawn only when the clipboard text is empty or the composer cancelled the browser's insertion. An empty draft never clears it. Tested: file-only paste then typing, text paste, slow render on an empty draft, undo, and two quick pastes in both orders.

## Part 3: leftovers of PR #74

Carried over: "Check for updates" in quick settings, the `app.checkUpdates` assistant command, and the brighter yellow sticky paper. The check uses Jini's `createUpdateCheckNow` over the public release list and never downloads or installs. The calendar source filter was already on main.

In the cloud hand-check the live request answered "GitHub is limiting requests", so the successful live replies were exercised only with fake responses.

## Part 4: leftovers of PR #58

Carried over:

- Bounded, redacted renderer page errors per eval case, recorded beside the grade and never changing it.
- A test that a click which already reached the app is never resubmitted.

Left out:

| Item | Why |
|---|---|
| `harness-error` grading, `outcome.mjs` and the diagnostic codes | Main has its own grading: only an unexpected approval card fails an errored attempt. |
| Approval click handling | Main's receipt-based `clickDecision` covers it. |
| Compatibility module | A parallel host, policy and receipt design, partly for OpenCode. Main verifies launch and model receipts its own way. |
| Preflight (server, page, seeded Library and Calendar rows) | Main waits for the engine and checks each case's baseline. Seed drops are matched by returned ID. |
| Run-stage tests | They test a `runCaseStages` split that main does not have. Main keeps proven failures through capture errors. |
| Trace-cause tests and report privacy | Already on main. |

No AI evaluation or model run was made.

## Part 5: proof for the faster type checker

**Result: no misses.** 226 injected errors across all 25 configs in `development/scripts/tsrs-oxlint-trial.mjs`; in every case tsc and tsrs both failed with the same file, line, column and code. All 25 configs were clean with both tools before injection.

Method: a throwaway worktree of origin/main (never pushed, removed afterwards), dependencies from the frozen lockfile, workspaces built first. One error at a time was appended to a source file of the config, both tools ran with `-p <config>`, then the file was restored. tsc 5.9.3 ran with `--noEmit`; tsrs 7.1.0-rc.2 (TypeScript 7.1.1-rc) with `--noEmit --noUncheckedSideEffectImports false`, as `typecheck:quick` and the CI trial do. "imported module type" assigns a real `@jini-ai/*` or `@difm/*` namespace import to `number`, which would pass silently if a tool resolved it to `any`.

A cell is the code both tools reported; `—` means not applicable (no `.tsx` file, or no such import).

| Config | wrong argument type | missing property | possibly undefined (optional) | possibly undefined (indexed) | unused @ts-expect-error | unhandled union (never) | unhandled union (return) | JSX wrong prop type | JSX unknown prop | imported module type |
|---|---|---|---|---|---|---|---|---|---|---|
| packages/commands/tsconfig.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | — | — | TS2322 |
| packages/contracts/tsconfig.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | — | — | TS2322 |
| features/library-media/tsconfig.build.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| features/secrets-vault/tsconfig.build.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| features/notes-office/tsconfig.build.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| features/chat/tsconfig.build.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| features/messaging-notify/tsconfig.build.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| features/learning/tsconfig.build.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| features/extensions/tsconfig.build.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| features/tasks/tsconfig.build.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| features/documents/tsconfig.build.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| features/admin/tsconfig.build.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| features/views-design/tsconfig.build.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| packages/notifications/tsconfig.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | — | — | TS2322 |
| packages/editor/tsconfig.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| packages/memory/tsconfig.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | — | — | TS2322 |
| packages/mcp-oauth/tsconfig.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | — | — | TS2322 |
| packages/scheduler/tsconfig.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | — | — | TS2322 |
| packages/pdf/tsconfig.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | — | — | — |
| packages/sheets/tsconfig.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | — | — | — |
| apps/desktop/tsconfig.main.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | — | — | TS2322 |
| apps/desktop/tsconfig.web.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | — | — | TS2322 |
| apps/desktop/tsconfig.preload.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | — | — | TS2322 |
| apps/desktop/tsconfig.renderer.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |
| apps/desktop/tsconfig.scripts.json | TS2345 | TS2741 | TS18048 | TS2532 | TS2578 | TS2322 | TS2366 | TS2322 | TS2322 | TS2322 |

One thing to know, not a missed error: `pnpm run typecheck:tsrs` (`scripts/typecheck-tsrs.mjs`) does not pass `--noUncheckedSideEffectImports false`, and exits 1 on a clean origin/main with TS2882 on CSS side-effect imports (for example `./pdf.css`), in the nine feature folders with stylesheets and `packages/sheets`. tsrs 7 turns that check on by default and tsc 5.9 does not. Left unchanged (Part 5 is no product change).

Limits: the errors are synthetic, in one file per config (a `.ts` file, plus a `.tsx` file for the JSX kinds). This shows agreement on these kinds, not on every possible error.

## Full check

Run after merging origin/main at 4fdf8092. Every command exited 0.

| Step | Exit | Result |
|---|---:|---|
| `pnpm install --frozen-lockfile` | 0 | no package-age exception |
| `pnpm run gates` | 0 | |
| `pnpm run guards` | 0 | |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | |
| `pnpm test` | 0 | 1443 tests, 1443 pass, 0 fail, 0 skipped |
| `pnpm run tool-coverage` (all files) | 0 | 174 tests, 174 pass; 526 of 526 executable tools covered, 0 failures |

Screens checked in Chromium at 960 and 760 px, light and dark: quick settings, sticky notes and both workbook notices. The unsaved state and its export menu were checked in dark only. No clipped or low-contrast text was found. Screenshots are not committed.

## Not done

- The private lessons tracker is not reachable from the cloud, so the bugs above are not recorded in it.
- No control was exercised by asking the in-app AI: no engine login or AI run is allowed here.
- Electron, macOS and Windows were not tested.
