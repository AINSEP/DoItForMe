# Headed AI demo run on the Mac, 2026-12-08

## Run

- Command: `pnpm run evals --suite demo --engine codex --judge codex --headed`, run under `nice -n 15`. App served on port 5233.
- Code tested: the main checkout (cc1cff2b).
- Time: 15:43 to 16:25 PST.
- Full per-case evidence: `development/evals/2026-12-08-demo-core.md` and `.json`.

**Result: 3 of 30 pass** (sheet-main, signing-cancel, memory-reject). 2 cases are OWNER-REQUIRED (reminder-accept and reminder-decline: someone has to see the desktop notification). 25 fail.

Load peaked at about 290 near the end of the run and fell to 35 once it stopped.

## Triage

Checked by the coordinator against each case's check lines.

### A. Setup broken: the AI was never tested (8 cases)

| Case | Error |
| --- | --- |
| calendar-main, calendar-dock, plate-main, plate-dock | The calendar seed's browser-rpc call is rejected: "The action received invalid input" (`decodeResponse`, browser-rpc.ts:15). For plate it shows as `Missing fixture requirement "today"`. |
| docs-main, docs-dock | `capture:doc-decoys Expected at least 2 rows, got 0`. The decoy docs aren't seeded. |
| chrome-share, chrome-cancel | `page.goto net::ERR_PROXY_CONNECTION_FAILED .../__proxy-denied`. These cases need a real Chrome with AINSEP and can't run headless. |

The calendar and docs setup failures are already handed to codex/evals-one-window.

### B. The task got done, but the check wanted a specific tool (likely too strict, 4 cases)

| Case | Evidence |
| --- | --- |
| files-main, files-dock | The file was moved and renamed, its bytes matched, and the viewer URL was correct. The only failures are `files.search/files.locate applied = -1` and `files.open applied = -1`. The AI reached the file without those tools. |
| todo-main, todo-dock | The only failures are `task.open applied = -1` and `endsOn: No assistant navigation recorded` on turn 3. |

**Decide for each:** is the tool required for the demo story? If it is, find out why the AI skipped it (tool description or routing). If it isn't, accept equivalent tools such as navigate. Don't weaken any outcome check.

### C. Real failures (11 cases)

| Case | Failure |
| --- | --- |
| inbox-main, inbox-dock, inbox-decline | **No approval card appeared.** The checks show "0 approval prompt(s)" and `chat.answerApproval`/`actionItems.decide` never ran. The approval flow for Action Items is broken, or the AI went around it. TOP PRIORITY. |
| stickies-main, stickies-dock | `stickies.pin` returns **invalid** each time the AI calls it. The create→pin→to_todo order never completes. stickies-main ended on the To-do page with no recorded navigation. |
| signing-main, signing-dock | `pdf.open` **failed**, 1–2 times per case. signing-main ended on a Folders viewer URL instead of the signing flow. |
| slides-main, slides-dock | The run ended on `#/library?tab=documents` instead of the deck. slides-dock never called `search_commands`, and slides-main had 1 engine tool failure. |
| sheet-dock | The xlsx fixture timed out (`locator.waitFor 8000ms`) and `sheet.read_range` was never applied. sheet-main passed. |
| docs-pending-decline | It **exported anyway** after the decline: there were export artifacts and doc.export/office.export ran. The run ended on a Folders viewer URL, and the pending-doc fixture's strict-equal check failed. This is an approval-boundary violation. |
| memory-accept | `memory.search` was not applied in the new chat, and there was no distinct conversation scope. The run ended on #/memory. |
| reminder-retry | "the exact target schedule must be present only after approval 0 !== 1". |
