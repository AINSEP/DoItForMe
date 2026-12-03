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
