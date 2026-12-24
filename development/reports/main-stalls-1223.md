# Main-process freezes and startup wait

## How it was measured

The web host (same services as the desktop app, no Electron) on a Linux cloud VM, with the desktop's own stall watchdog (200 ms) and a CPU profile. The profile was filled with made-up data through the app's stores and commands: 300 chats (one with 8,000 messages), 5,000 to-dos, 500 notes and docs, 80 decks, 20 sheets (two with 10,000 rows), 2,000 Library items (20 large PDFs), 3,000 events, 200 schedules, 2,000 memories. A fake agent streamed replies and made tool calls. The scripts live outside the repo.

Numbers are from this VM. Electron was not measured.

## Stalls found and fixed

| Cause | Where | Before | After |
| --- | --- | --- | --- |
| First run over existing history: each untitled record (every chat message) probed every earlier address number | `apps/desktop/src/main/route-slug-store.ts` | one stall of 242,351 ms (12,000 messages) | 770 ms |
| Each address lookup read its whole record family | same | 4,313 and 4,798 ms per calendar tool call | not seen |
| The skill mark asked for `skill.status` on every render, without end, while a finished reply was on screen | `apps/desktop/src/renderer/composition/chat-skill-feedback.tsx` | 17,634 calls in 182 s; 42,131 in 598 s; a backup took about 200 s | 4 calls; backup about 4 s |
| Tool-call redaction repeated a full rule pass for every field name and value | `packages/contracts/src/redaction.ts` | 1,384 ms for 5,000 task objects | 250 ms |
| A tool row redacted the whole input, then cut it to 20 items | `features/admin/src/adapters/tool-row-summary.ts` | 34 ms for 500×8 cells | under 1 ms |
| Loading a long chat ran a second credential pass in one loop | `features/chat/src/adapters/chat-session.ts` | 469 and 699 ms | not seen |
| A sheet or document edit serialized the old content twice and re-read what it had just written | `features/views-design/src/adapters/views/embedded-store.ts`, `embedded.ts` | 176 ms for a one-row append to 10,000×8 | 125 ms |
| An edit deep-copied a workbook it had just parsed for that edit | `features/views-design/src/adapters/views/embedded-sheets.ts` | agent appending rows to the two large sheets: 35 stalls, 21 s (with the two rows above) | 10 stalls, 2.6 s, worst 591 ms |
| The dashboard built and redacted every overdue to-do, then showed a few (every minute) | `features/admin/src/core/dashboard.ts` | about 520 ms of each refresh stall | not seen |
| Each catalog listing rebuilt every command's example | `packages/commands/src/index.ts` | about 200 ms inside tool-search stalls | not seen |
| The post-write hook decoded every plugin record after read commands too | `apps/desktop/src/main/composition/slices/extensions.ts` | ran on every command | reads skip it |

One new index, `route_slug_alias_owner`, goes through the existing route-slug migration path. No other schema change.

Unattributed stall records now carry `tool`: the command id or IPC channel that was running. Names only.

## Watchdog totals by phase (count / total / worst)

The "after" run was made before the last change (the workbook copy), which only affects sheet edits.

The two "before" runs are repeats on the old code. Run 2 stopped before the file phase (a harness fault), so it has no idle figure.

| Phase | Before, run 1 | Before, run 2 | After |
| --- | --- | --- | --- |
| Startup | 3 / 4,734 / 3,488 ms | 3 / 4,608 / 3,338 ms | 2 / 3,420 / 2,740 ms |
| Opening every page | 3 / 1,026 / 465 | 4 / 1,405 / 548 | 3 / 894 / 368 |
| Opening the largest items | 3 / 1,305 / 699 | 3 / 1,167 / 528 | 2 / 549 / 290 |
| Typing in the largest chat | 9 / 4,884 / 850 | 1 / 530 | 1 / 448 |
| Tool calls that list or search | 7 / 8,052 / 4,798 | 7 / 7,203 / 4,313 | 3 / 1,740 / 1,143 |
| Saving a doc and a sheet | 1 / 647 | 2 / 991 / 643 | 1 / 548 |
| Ten idle minutes | 10 / 5,005 / 587 | not run | 10 / 3,143 / 336 |

Search, backup, plugin on/off and a schedule firing showed no stall after the fixes. Run 1 also had 35 stalls (21 s) in one chat turn: by mistake the fake agent re-ran the seeding plan there, appending rows to the large sheets.

## Left, not fixed

- **Calendar plugin (another branch owns it).** `plugins/agent/difm-calendar/src/core/sources.mts:8` builds a new `Intl.DateTimeFormat` on each `dayBounds` call, once per dated to-do. It is about 200 ms of every remaining idle stall (about 310 ms, once a minute, dashboard open) and of the calendar page stalls. Fix: work out the range's two days once in `taskEntries`, or keep one formatter per zone. That alone should put these under 200 ms.
- **Module loading.** About 2.7 s at startup. `playwright-core` loads on the first chat turn (about 450 ms) and jsdom on the first document save (about 500 ms).
- **Command registration.** About 700 ms at startup validating command examples.
- **SQLite `BEGIN` wait.** One 468 ms wait in a before run. The holder of the lock is not proven.
- **Large sheets.** An append to a 10,000-row sheet still stalls about 210–260 ms: the whole stored workbook is parsed, recalculated and written on the main thread. Going further needs per-row storage (a schema change) or a worker.

## JINI GAP

- `@jini-ai/core` 0.7.49, `dist/redaction-spans.js:62` (`collectMatches`), called from `dist/redaction-collectors.js:67`: every pattern runs on every string, with no cheap first check. 5,000 small task objects still take 250 ms after the app-side fix, and it is the top frame of the remaining 1,143 ms tool-call stall (about 420 ms).
- `@jini-ai/daemon` 0.7.49, `dist/tool-result-media.js:91` (`redactToolOutput`): redacts the whole tool result on the main thread; about 470 ms in that stall.

## Startup wait (`await packages.ready`)

Five starts each, web host, medians. The wait is `libraryReady` to `bundledPackagesReady`.

| Start | Wait | Entry to commands mounted |
| --- | --- | --- |
| First run, empty profile | 3,241 ms | 3,706 ms |
| Second run, empty-profile data | 832 ms | 1,175 ms |
| Second run, heavy profile | 843 ms | 1,204 ms |
| One bundled plugin changed | 923 ms | 1,257 ms |

The window opens after `startServices` returns (`apps/desktop/src/main/index.ts:205` and `:234`). Code between the wait and the window that reads installed packages (seen in a trace of plugin-table reads):

- `apps/desktop/src/main/computer-use/wiring.ts:315` and `:326`, from `composition/workspace.ts:71`
- `apps/desktop/src/main/composition/slices/messaging-notify.ts:73` and `:75`, from `composition/index.ts:69`
- `features/tasks/src/adapters/schedule/upgrades.ts:37`, from `schedule/service.ts:213` and `composition/index.ts:75`

By reading the code, `apps/desktop/src/main/browser-tab/wiring.ts:207` (from `composition/workspace.ts:68`) also looks a package up, and `composition/workspace.ts:69` does in eval runs only.

**Smallest safe change to consider:** keep the order. A second run still reads and zips every bundled plugin to compare digests. Write each plugin's digest into the bundled catalog at build time, and skip the zip and preview when the installed digest matches. How much of the 0.8 s that removes is not measured (catalog code used about 240 ms of CPU; the rest is waiting, mostly on files).

## Not covered

- Typing into the document editor: the harness did not find the editor.
- Mouse editing in the sheet grid: sent, but not verified to have changed a cell.
- Exporting the large sheet and a doc returned an error in the harness; not investigated.
- Library export waits for an approval card, so it was left out.
- Electron, macOS and Windows.

## Final checks

On the final code, all exit 0: `pnpm run gates`, `guards`, `guards:fixtures`, `features:check`, `pnpm test` (151, 684 and 682 tests, none failed or skipped), and tool coverage (22 files, 177 tests; catalog 647, 527 executable, all covered, 0 failures). The Electron and desktop packaging suites were not run.
