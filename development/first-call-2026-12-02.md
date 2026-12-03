# First-call compatibility

Based on the gate-registry merge at `0c3a591` on `integrate/overnight-1203`. Reviewed the Dec 2 quick and stress reports, including the rejected calls whose outcomes eventually succeeded.

- Task commands accept title and due filters, stable due sorting, pagination, and plain To-do creation with optional priority. Omitted step notes keep their value. To-dos use the existing due-date field, and relative weeks start Monday.
- Office commands share ID resolution. Closed Docs and Sheets can be read directly. Chat export saves accepted text and reports suggestions awaiting owner approval.
- Memory proposals default to a fact. A flat desktop reminder uses the workspace time zone and the existing approval flow. Page commands share ID, revision, and route parsing. Plugin commands accept a unique display name. Action Items and Design provide clearer next steps through their existing commands.
- `get_page_context` is the one new read command. It refreshes the initiating chat’s workspace and selection through the existing editor exchange. PDF and Library handles still use their existing access rules.

## Verification

`npm ci`, the sortable-nav workspace build, and `npm run gates` passed. Parity covered 485 routes and IPC actions. Synthetic command calls verified both Office identifiers, accepted-text export with pending suggestions, memory and reminder defaults, step note preservation and clearing, ambiguous plugin names, and the live context exchange.

Playwright MCP used bundled Chromium at `http://localhost:5245` with disposable data. Inspected all four saved [screenshots](first-call-2026-12-02/). Widened the task title field and aligned pagination after the first visual pass.

| Control or flow | Result | Observed |
|---|---|---|
| Priority picker and dialog | Pass | Created and edited To-dos, selected low, normal, and high, and confirmed saved values. Closed by icon and Escape. Spanish labels and tooltip were present. |
| Previous and next page | Pass | Seeded 500 To-dos. Used both directions at 1280 px and observed pages of 50 single-line rows at 1280 and 1440 px. |
| Workspace context | Pass | Captured a selected task, a quick-note row, a selected slide, and a page-two PDF signing field with IDs and revisions. Library returned the Documents tab, title query, and visible file handle. |
| Live task binding | Pass | Resolved a table of matching tasks, filtered to the current local week and sorted by due date. |

Added 18 natural-language eval cases with a zero-failed-tool budget. Real engine turns remain for the coordinator. No automated test suite or AI eval was run here.

The standalone fetch succeeded. Git could not write the linked worktree’s `ORIG_HEAD` during merge. The fetched `origin/main` is already an ancestor of the integration base.

## Verification (Sonnet)

Gates exit 0 at a1f4bab and again after the fix. Real engine turns on port 5245 with fake data. Eval reports: `development/evals/2026-12-03-case*.md`. Screenshots: `first-call-2026-12-02/check/sonnet-*.png`.

**Evals, Codex's 18 cases.** Claude 8/18 pass, Codex 10/18 pass (plus `first-call-view-live-tasks` passed on Codex after a scenario fix). Raw failures:
- Seven cases hit the turn-idle timeout on both engines (task-step-notes, doc-unopened, sheet-unopened, plugin-read-file, action-items-continuation, and design-title-only on Claude; also Codex design-title-only). In the ones I opened, the engine had finished (`end_turn`, reply saved) within seconds and the functional checks passed; the harness kept waiting 180 s (Claude) or 480 s (Codex). Likely a "Stop button" idle-detector issue in `evals/lib/drive.mjs`, not an AI failure. Not fixed.
- Rejected first calls that are real: `memory.propose` with `content` instead of `text` (Claude); `office.export` with `format: "markdown"` (Claude; schema wants `md`); `design.board.list` with `title` (Claude; fixed in 724483e by accepting `title` as a filter); `page.pin` without `revision` (Claude, view-live-tasks); Codex `view-target` 1 failed call; Codex `plugin-read-file` 3 failed calls (not inspected).
- `first-call-view-live-tasks` used surface `dock` on the chat route, which has no dock button, so it failed at 0 s on both engines. Changed to `main` (uncommitted scenario fix, committed below). Reruns: Claude failed (page.pin first call, judge 5/10), Codex passed.

**Hand prompts (failed first calls, main chat page / side panel).**

| Prompt | Claude | Codex |
|---|---|---|
| add to-do, due next Friday, high | 0 / 0 | 0 / 0 |
| what am I looking at? | n/a (no to-do on chat page) / 0 | n/a / 0 |
| export Team Offsite Plan as PDF (pending suggestion) | 0 / 0, says suggestion pending | 0 / 0, says pending |
| show me my next 50 to-dos | 0 / 0 | 1 / 1 (`assistant_render_ui` schema over 4096 bytes on a 50-row table) |

**UI.** With 500 fake to-dos the list shows "Tasks 1-50", next goes to "51-100" (page 2 shown, rows single-line). New-task dialog has Priority (No priority default). A first-run "Set up your workspace" modal covers the page on fresh data; unrelated to this job.

**Left.** Idle-detector timeouts in the eval harness; aliases for `memory.propose` (`content`), `office.export` (`markdown`) and a default revision for `page.pin`; Codex rendering a large table through `assistant_render_ui`; priority is not shown as a list column.
