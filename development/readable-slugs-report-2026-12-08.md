# Readable slugs · December 8, 2026

Status: **incomplete**. The worktree is on `codex/readable-slugs` from `c03898926329069625d0bb17bbc5e2960439994a`. Guard comparison base is `d27f3d41`. No commit or push.

## Route inventory

These are the record-addressing routes found in the parity inventory and the route readers/builders. Static tabs, pagination offsets, filters and UI mode flags are not record addresses.

| Record | Existing route or address |
| --- | --- |
| Slide decks and presented slides | `#/slides/:id`, `#/slides/:id/present/:mode/:slideId` |
| Office documents and legacy notes | `#/office-docs?id=:id`, `#/notes/:id` |
| Worksheets and imported spreadsheets | `#/office-sheets?id=:id`, `#/sheets/:id` |
| PDFs | `#/pdfs/:id`, `#/pdfs/:id/sign` |
| Design boards | `#/design/:id` |
| Saved views, pinned custom pages and embedded editors | `#/views?view=:id`, `#/view-:id`; embedded editors are addressed within their containing view or Office record |
| Plugin pages and plugin-defined task types | `#/plugin/:pluginId/:routeKey`, `#/tasks-:type`, `?type=:type` on task/inbox routes. These already use readable registered keys. The Plugins and Agent Plugins lists use static tabs and select individual packages in the UI. |
| Tasks | `#/tasks/:id`, `#/tasks?task=:id`, `#/tasks-:type?task=:id`, `#/work-inbox?task=:id` |
| Stickies | `#/tasks?panel=stickies&sticky=:id` |
| Folders | `#/folders?folder=:id`, `#/files?folder=:id`; legacy path entries include `#/folders/:id`, `#/files/:id` |
| Folder selections and file viewers | `#/folders?folder=:id&item=:key`, `#/folders?item=:key`, and the `#/files` alias. Keys are `library:<id>`, `office:<id>`, `deck:<id>`, `board:<id>`, or `page:<id>`. The `tab=viewer` flag opens the item in its viewer. |
| Library and Media | `#/library/:id`, `#/library-media/:id`, `#/library-documents/:id`, and legacy file viewer paths listed under folders |
| Memory | `#/memory`, `#/settings?tab=memory`; no memory entry in the route readers inspected |
| Schedules, watches and run history | `#/schedules?run=:cursor`; The schedule/watches lists themselves do not carry a record ID |
| Chats, message search and approvals | `#/chat?conversation=:id`, `#/chat?conversation=:id&message=:id`, with `&approval=:id` for approval cards |
| Phone runs | `#/work-inbox?phoneRun=:id`, `difm://work-inbox?phoneRun=:id` |
| Dashboard notifications | `#/dashboard?notification=:id` |
| Calendar events | `#/calendar?date=:date&event=:id`, including provider-prefixed keys |
| Action items and meeting review | `#/action-items?item=:id` |
| Saved charts | `#/playground?tab=saved&chart=:id` |

No tracked `*.blank.sqlite` files were found at the starting revision. The new deck migration has an in-memory blank database regression that asserts zero deck and alias rows.

## Local implementation and verification

- Added shared ASCII slug generation and allocation, a slide-deck migration with a unique slug index and rename aliases, and slide editor routing and deck command changes. The presenter mode keeps the stable child slide ID unchanged.
- Slide demo end-route checks and the slide journey now map the route slug back to the exact deck UUID in SQL. Demo-script cases, evals and journeys were not launched.
- Five focused Node tests passed for normalization, suffix collisions, slide backfill and alias persistence, UUID resolution, zero-row blank migration, and replacing a browser URL without losing its presenter state or adding history.
- `pnpm run guards:fixtures` and `pnpm run playbook:check` passed. The baseline parity pass reported 695 entries and zero classification errors. The tool-coverage allowlist check reported zero grandfathered entries.
- `pnpm test` passed with 63 tests after the storage and navigation changes. The subsequent URL-history regression passed separately.
- `DIFM_GUARD_BASE=d27f3d41 pnpm run gates` passed type checks and builds, then found two new complexity violations. They were refactored without changing allowances. The next standalone guard run flagged an unhandled redirect error, which now receives a classified renderer warning. The final standalone guard recheck passed at `d27f3d41`. The full gates command was not rerun end to end after those fixes.

## Browser-mode hand-check

Ran the app in browser mode on `http://localhost:5249` with a throwaway profile. Used headless Chromium, so screenshots show the viewport only and do not contain a native address bar. The URL assertions below were read directly from the browser.

| Action | Observed URL or outcome |
| --- | --- |
| Created **Q3 Launch Deck** in the Slides UI | `#/slides/q3-launch-deck` |
| Opened the generated UUID link | Replaced with `#/slides/q3-launch-deck` without an additional history entry |
| Renamed it **Q3 Launch Deck Revised** and reopened its previous slug | Replaced with `#/slides/q3-launch-deck-revised`. Both URLs returned the exact same deck UUID. |

Both requested prompts were submitted. “open the Q3 launch deck” remained in progress without a response, and “open slides/q3-launch-deck” remained queued behind it. Neither live-chat navigation was verified.

Viewport captures: [created](readable-slugs-2026-12-08/deck-created.png), [renamed](readable-slugs-2026-12-08/deck-renamed.png).

## Outstanding

Extend persistence, canonicalization, backward links, context tools and exact-record fixture coverage to all remaining route families. Verify the required hand-checks, including title and slug navigation through a live in-app agent and old `difm://` links. Dropping the hash remains a separate history routing and Electron protocol follow-up.
