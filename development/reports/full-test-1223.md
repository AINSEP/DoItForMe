# Full check of `feat/event-links-1222` (PR #306), 2026-12-23

Base: `origin/main` 0012cd5a (an ancestor of the branch). Start: 3695a71b. Node 24, Linux cloud container, synthetic engine.

## Results

| Part | Exit | Result |
| --- | --- | --- |
| `pnpm run gates` | 0 | pass |
| `pnpm run guards` | 0 | pass |
| `pnpm run guards:fixtures` | 0 | pass |
| `pnpm run features:check` | 0 | pass (11 workspaces) |
| `pnpm test`, first run | 1 | 147/147, 635/635, 609/610 |
| `pnpm test`, after the fix | 0 | 147/147, 635/635, 610/610, 0 skipped |
| `pnpm run tool-coverage` (all 18 files) | 0 | 170/170, 0 skipped; catalog 646, executable 525, covered 525, unavailable 121, failures 0 |

The new tests all ran and passed: event-link migration, the three event-link coverage cases (including page and address),
the second-Stop upload case, the 159-character title, the merge past the last filled row, and the report privacy tests.
The new `assistant-tasks.test.ts` failed once (below).

## Fix

`3540c7a1`, `apps/desktop/src/main/composition/bridges/assistant-tasks.test.ts`: the test used `'event'` as a task id.
`readTaskLocation` (`packages/contracts/src/task-location.ts:58`) accepts only UUIDs, so the dashboard notification row
was never matched. The test was wrong, not the product. Assertions are unchanged. The file is new on this branch, so there
is no `main` result to compare.

## Review (report only, nothing changed)

### 1. Event links: one unmarked path to the assistant

A custom page whose data comes from the task query gives the assistant event-link task titles **unmarked**, through
`view.inspect` (`apps/desktop/src/main/composition/view-inspection.ts:21`, risk `read`, no approval).

- `apps/desktop/src/main/composition/bridges/views-records.ts:9` wires `bindViewTaskQuery(bindTaskQuery(tasks))`.
- `features/tasks/src/core/page-query.ts:28-29` queries as `actor: 'agent'` but never calls `forAssistant`.
- `features/views-design/src/adapters/views/resolve.ts:22` returns those rows; inspection samples them after secret redaction only.

Checked with a throwaway in-memory probe: `forAssistant` gave "Task from an event link", while the view query returned the
sender's title word for word. The probe stopped at the query; `view.inspect` itself was not called end to end.
`task.list` is marked (`features/tasks/src/tools/records.ts`), so only this view path is open.

Also noted:
- Page control labels contain task titles. Jini lists them in `untrustedFields`; this is intentional.
- No sender-driven action was found that runs without approval: a delivery only creates a task. The assistant can
  `eventLink.event` retry and `eventLink.change` pause without a card (both local and reversible).

### 2. Dashboard approvals section

No. It shows only card titles and action-item titles (`apps/desktop/src/main/composition/bridges/admin-dashboard.ts:61-71`).
Task card titles are fixed strings ("Run task", "Confirm task status?"); the task title is in the card detail, which the
section does not read.

### 3. Styled spreadsheets near 850 rows

Yes, saving can hit the limit, but it depends on width. Measured with generated XLSX files (font, fill, four borders,
alignment; about 122 characters a cell) and a headless `sheet.style` save:

| Size | Grid after opening | After save |
| --- | --- | --- |
| 850 x 20 | 2,074,846 | 2,075,653 |
| 850 x 57 | 5,935,130 | 5,935,937 |
| 850 x 58 | 1,512,763 (styles dropped) | 1,513,576 |

- Just over the limit on opening: `packages/sheets/src/adapters/layout.ts:65-70` silently drops cell styles from the grid.
  The person sees an unstyled sheet with no notice.
- Just under it: about 64,000 characters are left, roughly nine more styled rows at 57 columns. After that
  `packages/contracts/src/embedded-editors.ts:36` rejects each save. The alert reads
  `patch.grid: Too big: expected string to have <=6000000 characters`. "Retry saving workbook"
  (`features/views-design/src/react/views/EmbeddedSheet.tsx:222`) sends the same grid, and export stays disabled
  while unsaved (`:162`).
- The message was reproduced from the schema and formatter. The on-screen behaviour is from reading the code, not a browser.

### 4. Draft marks and the signing card

- **Stale draft mark:** `features/chat/src/react/draft-marks.ts:59` records an insertion even if no text lands, and `:44`
  does not clear it while the draft stays empty. The next typed words count as pasted, and a typed `/skill-group-` command
  counts as not the person's own. Reproduced on the marks store. A likely trigger is pasting a file that also offers
  `text/plain`; that was not checked in a browser.
- Minor: only 20 marked texts are kept (`:17`), so an older held message can come back unmarked.
- Signing card: no wrong or stale state found. Its revision key includes the listed rows, so a changed date or draft asks again.

## Not run

AI evals, scripted journeys, any sign-in or real engine, browser hand-checks, macOS/Windows packaging. No PR was opened,
marked ready or merged.
