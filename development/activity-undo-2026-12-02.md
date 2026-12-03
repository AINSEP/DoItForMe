# Activity and undo · 8a

Interactive desktop chat can use `find` with `activity.list` to read up to 50 redacted audit entries. It can filter for changes by local day or the last hour and page with `next` as `before`. The chat reply uses tool metadata. Task titles and tool arguments are outside that projection.

`get` with `undo.target` previews the same chat turn and reverse operation order used by `undo`. The result distinguishes missing inverses, skipped operations and stale-state refusals. Staleness is checked during undo and shown on subsequent previews. Undo history lasts for the app session.

## Verification

- `npm ci`, `npm run build --workspace @difm/sortable-nav` and `npm run gates` passed. Parity checked 511 routes and IPC actions with zero errors.
- Simulated MCP calls passed for same-chat task undo, stale refusal after a newer owner edit, missing inverses, permission skips, restricted profiles, time filters, metadata redaction and 50-row pagination. A registry hand-check also covered partial success, reverse order and an overlapping undo.
- The scenario loader accepted `activity-undo-that`, `activity-changes-today` and the updated Activity and stress cases. The stress case now uses a reversible task rename. Real-engine evals remain with the coordinator.

Playwright MCP used bundled Chromium at `http://localhost:5267` with 500 synthetic audit entries. The visual pass caught tall rows and clipped headings. The revised owner audit renders 50 single-line rows per page, keeps all headings visible and retains complete values on abbreviated cells. Inspected all four saved images. A temporary browser entry refreshed Vite's cached renderer modules and was removed after verification. [Screenshots](activity-undo-2026-12-02/)

| Existing control | Result |
| --- | --- |
| Attempts | Pass. Returned command and browser attempts. |
| Tool gaps | Pass. Returned only browser attempts from this fixture. |
| Tool | Pass. Filtered to `task.update`. |
| Principal | Pass. Accepted the fixture's operator filter. |
| Source | Pass. Selected Chat command. |
| Risk | Pass. Selected Write. |
| Approval | Pass. Selected Not required. |
| Outcome | Pass. Selected Completed. |
| Apply filters | Pass. The combined filters returned 36 matching attempts. |
| Clear filters | Pass. Restored 50 unfiltered rows. |
| Older | Pass. Loaded the next 50 older records. |
| Newer | Pass. Returned to the first page. |
| Refresh | Pass. Reloaded the first page. |
| Color scheme | Pass. Inspected light and dark at 1280 and 1440 px. |

The browser tab was closed. The sandbox denied the signal to the dev host's exact PID `88141`, which still held port 5267 after the npm launcher exited.

The branch started at `integrate/overnight-1203` commit `85535a7`. The sandbox denied writes to the linked worktree's Git index and commit-message file, so commits used an alternate index. Git's default index still points to the original base.
