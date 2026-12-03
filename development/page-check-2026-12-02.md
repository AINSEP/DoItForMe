# Page self-check · Dec 2, 2026

`view.inspect` resolves read bindings for an accessible page ID and revision. It reports the default canvas labels, component row counts, bounded sample rows, and errors by node and slot. It shares slot validation and fallback handling with the canvas. Page Builder now inspects before reporting completion and inspects the new revision after repairs.

`task.list` and the `tasks.list` page binding accept exact or open status, relative due-date windows in the workspace time zone, and due-date ordering. Weeks run Monday through Sunday. The page binding can project up to 500 tasks into table rows and refresh when tasks change.

## Verification

`npm ci`, `npm run build --workspace @difm/sortable-nav`, and `npm run gates` passed. Playwright MCP hand-checks used bundled Chromium at `http://localhost:5265` with `.difm-test/data` and fake data. Reviewed [1280 light](page-check-2026-12-02/my-week-light-1280.png), [1440 light](page-check-2026-12-02/my-week-light-1440.png), [1280 dark](page-check-2026-12-02/my-week-dark-1280.png), and [1440 dark](page-check-2026-12-02/my-week-dark-1440.png).

| Control or state | Result | Observation |
| --- | --- | --- |
| Refresh data icon | Pass | Clicked in English and Spanish. The icon exposes the translated tooltip and accessible name. |
| Task, due-date and status headers | Pass | Each sort responded. The due-date header reversed and restored the sample order. |
| Live rows and filters | Pass | A new task appeared in the open page at the same revision. Done, undated and out-of-week fixtures were excluded. A date on opposite sides of midnight matched only the correct time zone. |
| Broken binding and repair | Pass | The canvas and inspection named the failed rows binding. The repaired revision returned three rows and zero errors. Inspection rejected the stale revision. [Broken binding](page-check-2026-12-02/broken-binding-dark-1280.png) |
| Empty week | Pass | The canvas displayed an empty state. Inspection returned zero rows and zero errors. [Empty week](page-check-2026-12-02/empty-week-dark-1280.png) |
| Work queue keyboard scroll | Pass | Inspection counted 500 rows. The table mounted at most 20 dense, single-line rows during the check. After adjusting row sizing, End reached the fully visible last row with the header still in view. [Work queue](page-check-2026-12-02/work-queue-dark-1280.png) |

## Handoff

The coordinator can run the three `stress-my-week` cases for real chat turns. The scenario files loaded successfully. No automated test suite or live engine eval ran.

GitHub confirmed that remote `main` matched the worktree base. The sandbox denied the worktree index lock, so the commits were prepared in a local scratch clone and bundled. The browser closed. The sandbox denied SIGTERM to the detached dev host, which was still listening on port 5265 as PID 16132 at the last check.
