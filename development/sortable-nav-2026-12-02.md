# Sidebar on @difm/sortable-nav (2026-12-02)

Branch `claude/nav-dnd`. This continues `sortable-nav-handoff-2026-12-02.md`. The sidebar's drag and drop now runs on the reusable package `packages/sortable-nav` (DOM-free core plus a dnd-kit React adapter), replacing the hand-rolled pointer code from d84af07.

## What changed

- **`packages/sortable-nav/src/react/`**: the new headless React adapter, exported only as `./react`.
  - **Components:** `SortableGroups`, `SortableGroup` and `SortableItem`.
  - **Input:**
    - Mouse: 5 px threshold; Ctrl/Cmd/right-click never drag.
    - Touch: 250 ms long-press, 5 px tolerance.
    - Keyboard: Space only, so Enter still navigates.
  - **Drag handling:**
    - Collision detection is custom: a section drag takes the section under the pointer, an item drag takes the item, then the section, then the nearest item.
    - Arrow keys during a keyboard drag go to the next section or item.
    - The click after a drag is cancelled.
    - The drag preview uses `DragOverlay`. Auto-scroll is built in.
  - **Menu:** the move menu is ported from the old `SidebarRowMenu`.
  - **Shortcuts and announcements:** Alt+Arrow moves the focused row. dnd-kit live announcements play during a drag, and a polite status follows each move. All strings go through `translate`.
  - **`useSortableOrder`:** uses a load/save/subscribe port, with a `ready` flag, chained saves, and a reload after outside changes.
  - **`style.css`:** themed through `--jini-sortable-*` properties.
- **DIFM:**
  - **`contracts/sidebar.ts`:**
    - The stored order is versioned: `{ version: 1, groups }`.
    - The old `{ sections, items }` order is migrated on read: `z.union([versioned, legacy.transform(migrate)])`.
    - Command outputs use the versioned schema only.
  - **`nav/sidebar-layout.ts`:** rewritten on the core. `moveSidebar` maps to `applySortableCommand`, and `sidebarRequestFor` maps a UI command back to a `changeSidebar` request.
  - **`main/commands/sidebar.ts`:** `sidebar.list`, `sidebar.move` and `sidebar.reset` keep their inputs. The list adds `handle` (`group:<section>`, `item:<id>`).
  - **`AppSidebar.tsx`:**
    - Each section is a `SortableGroup` with DIFM's own heading button. In the rail it is a plain divider.
    - Each page is a `SortableItem` around a one-row Jini `Sidebar.Nav`, so the icon, active state and rail tooltip stay Jini's.
    - The duplicate panel ids are removed.
    - The order is saved through a port in `use-interface-preferences.ts`: `readDisplay`, `changeSidebar`, `onDisplayChanged`.
  - **Deleted:** `sidebar-drag-session.ts`, `sidebar-drop.ts`, `use-sidebar-dnd.ts`, `use-sidebar-order.ts`, `SidebarRowMenu.tsx` and `nav/sidebar-steps.ts`.
  - **Strings:** Spanish strings were added for the new announcement keys.
  - **Gates:** `pretypecheck` now also lints and typechecks the package.
- **Docs:** `packages/sortable-nav/README.md` (usage) and `development/jini-requests-sortable-nav.md` (API, how each Jini rule is met, and what Jini's Sidebar would need).

## What I ran

- **`npm run gates`** (parity, i18n check, lint, typecheck, build): **pass**, exit 0, after the last code change.
- **No automated tests** were run.
- **Hand-check setup:** browser mode on **port 5201** (`DIFM_USER_DATA_DIR` = a **copy** of the scratchpad `data-1`, which holds an old-format order).
  - Driven by playwright-core with Playwright's bundled Chromium 1228, never Chrome.app.
  - Real `page.mouse` down/move/up drags; touch via CDP `Input.dispatchTouchEvent`.
- **Processes and ports:** processes were stopped by exact PID. Port 5176 and the owner's userData were not touched.

## Hand-check results

| # | Check | Result | Screenshot |
|---|---|---|---|
| 1 | Old-format order migrates on load (Studio second, Schedules first in Tasks, as saved) | Pass; no duplicate ids | `01-migrated-initial.png` |
| 2 | Hovering a row shows "…" | Pass | `02-hover-more.png` |
| 3 | Drag WORK heading below OFFICE (drop line, preview, dimmed source) | Pass: office, work, …, "Moved Work." | `10-…`, `11-…` |
| 4 | Drag FILES heading above TASKS | Pass | `12-…` |
| 5 | Drag Memory into Office between Docs and Sheets | Pass: docs, memory, sheets, slides; "Moved Memory to Office." | `13-…`, `14-…` |
| 6 | Drop a page on a collapsed heading (Schedules onto TASKS) | Pass: first in Tasks, which stays collapsed | `15-…` |
| 7 | Plain click and 2 px jitter click navigate; a click after a drag navigates | Pass (`#/library`, `#/office-docs`, `#/tasks`) | `16-after-clicks.png` |
| 8 | Drag that returns to its own row in the same section | Pass: no change, no navigation | n/a |
| 9 | Escape during a mouse drag cancels | Pass | n/a |
| 10 | Section chevron collapses and expands | Pass | `16-…` |
| 11 | Keyboard: Space picks up Inbox, ArrowDown, Space drops; focus stays on the link | Pass: "Moved Inbox." | `17-keyboard-drag.png` |
| 12 | Enter on a focused link navigates; Escape cancels a keyboard drag | Pass | n/a |
| 13 | Shift+F10 menu, arrows plus Enter (Move down), ArrowRight/ArrowLeft submenu, Escape returns focus, Alt+ArrowUp | Pass | `18-keyboard-submenu.png` |
| 14 | Space on a section heading drags the section (does not toggle it) | Pass | n/a |
| 15 | "…" on the STUDIO heading, then Move up; focus returns to the heading | Pass | `19-heading-more-menu.png` |
| 16 | Right-click, Move to section ▸ Tasks | Pass: "Moved Action Items to Tasks." | `20-context-submenu.png` |
| 17 | Reset from the context menu | Pass: default order, "Sidebar order reset." | `08-context-menu.png` |
| 18 | Auto-scroll near the bottom and top edges (520 px window) | Pass: scrollTop 0 → 635 (max) → 0 | `21-autoscroll-bottom.png` |
| 19 | Dark theme: drag line, preview, menu and submenu | Pass | `22-…`, `23-…` |
| 20 | Collapsed sidebar (rail): no "…", no custom menu, drag does nothing, click navigates, tooltip shows | Pass | `25-rail.png` |
| 21 | Settings › User Interface › Reset sidebar order; the sidebar updates live through `subscribe` | Pass | `26-settings-reset.png` |
| 22 | Persistence across page reload | Pass: identical | `24-after-reload.png` |
| 23 | Persistence across a web-host restart; stored as `{"version":1,"groups":…}` | Pass | `28-after-host-restart.png` |
| 24 | Touch: a quick swipe does not drag; a 400 ms long-press then move reorders; a tap navigates | Pass | `27-touch-long-press-drag.png` |
| 25 | Pinned Chat stays first and is not draggable | Pass (it is outside the sortable list) | all |
| 26 | Real chat to Codex (Codex CLI, 6.2 Sol): "Move Studio to the top of the sidebar." | Pass: `sidebar.list` and `sidebar.move` (agent) applied, and the open page updated live after 72 s with no reload | `29-codex-moved-studio-top.png` |

Screenshots are in `development/sortable-nav-2026-12-02/`.

## Fixed during the hand-check

- **Section drags picked the wrong neighbor.** closestCenter over whole sections chose wrongly when sections differ in height: Work dropped on the Office heading landed above Studio. Section drags now take the section under the pointer, and use the nearest section only for keyboard drags. This fix is commit `73b47a2`. Checks 3 and 4 were re-run after it.
- **A stray drop line showed during a drop onto a collapsed heading.** The pointer had crossed Files on the way, so a stale line stayed in Files (`15-…`); the drop itself was correct. The line is now hidden while a collapsed section is the target. This is a CSS-only change made after the hand-check and **not re-checked in the browser**. Gates pass.

## Open issues and notes

- **Saved spots of hidden pages are dropped.** The core drops ids that do not exist now. A page from a disabled plugin therefore loses its saved spot after the next move, which the old DIFM layout kept. This is by design in the core (see the handoff). If it matters, the merge would need a "keep unknown ids" option.
- **Crossing sections and coming back.** An item dragged across a section heading previews in that section right away. Coming back to the exact starting point leaves it there, because the layout has shifted; moving a little further brings it back. This is standard dnd-kit multi-container behavior.
- **Section ids in the stored order are no longer validated.** They are now any string (`itemId`) rather than the `sidebarSection` enum, so the type matches the package's `SortableOrder`. Unknown ids are dropped on merge.
- **Codex chat issues (chat owner, not sidebar code).**
  - One of Codex's 5 tool calls failed: `check_messages`, a messaging tool.
  - The reply text is still joined mid-sentence ("…to the top.Studio is now…").
- **Console 404.** A `Failed to load resource: 404` console error showed in most runs. A dedicated check did not reproduce it, and it looks unrelated to the sidebar.
- **Not tested:** Electron, Windows, and touch on a real device.

## Follow-up: two known gaps fixed (branch `claude/sortable-gaps`)

This fixes the first two items under "Open issues and notes" above.

### 1. Saved spots of hidden pages are kept

- **`mergeSortableOrder`** builds the full order first: unknown groups stay in the saved group order, and unknown items stay in their saved group. An unknown item belongs to the first group that lists it, even if that group is unknown too. A known item still belongs to the first known group that lists it.
  - By default the result is that order filtered to what exists now, which is the same output as before.
  - `{ keepUnknown: true }` returns the full order.
- **`applySortableCommand`** checks the command against the shown order, so it still throws for hidden ids. It then applies the command to the full order. `insertNear` only moves the named id next to its shown anchor, so hidden ids keep their places and never decide where the move lands.
  - `{ prune: true }` applies the command to the shown order, which drops unknown ids (the old behavior).
  - `reset` still clears everything.
- **DIFM** needs no change. `sidebar.move` goes through `applySortableCommand` and keeps unknown ids by default. The stored schema already accepts any section id.

### 2. Crossing a heading no longer jumps early or sticks

- **The old cause.** The old item collision checked the item under the pointer first, then any group under the pointer. Gaps and headings therefore counted as "first in that group" the moment the pointer touched them. After the preview moved the item, the layout shifted by one row, so the starting point no longer mapped back.
- **New rule** (`react/collision.ts`):
  - An item drag is placed by the dragged row's top edge against the row centers as they would be without the dragged row.
  - Those centers do not depend on where the preview put the row. The same pointer position therefore always gives the same place, and the starting point gives back the starting place.
  - A heading is crossed at half its height, in both directions.
  - A heading is its own target only when its group shows no other items (collapsed or empty). Otherwise it means "first in that group".
  - A cross-group landing below an item is passed to `previewItemMove` with the new `position: 'after'` option, through the collision data.
- **Unchanged:** section drags still take the section under the pointer, and keyboard drags still use the nearest center.
- **Fixed during the hand-check: an infinite update loop.** The first version read live rects on every collision. After the preview moved an item into another group, only the moved row had been re-measured, while the group and its neighbors still had stale rects. The rule then flipped the item back and forth until React hit "Maximum update depth exceeded" and the page went blank. The geometry is now taken once when the drag starts. dnd-kit's `Rect` objects follow scrolling, so the snapshot stays right during auto-scroll. The current group and item order come from the sortable data, which is always fresh. The collision is now made per `DndContext` with `createSortableCollision()`, which replaces the `sortableCollision` export, and it is reset on drag start.

### What I ran

- **`npm ci`, `npm run build`:** pass.
- **`npm run gates`** (parity, i18n check, lint, typecheck, build): **pass**, exit 0, after the last code change.
- **No automated test suites.** A one-off node script against the built core checked keep, restore, prune and the `SortableCommandError` throw; it is not committed.
- **Hand-check setup:**
  - Browser mode on **port 5209**, with `DIFM_USER_DATA_DIR` set to a fresh scratchpad data dir.
  - Driven by playwright-core with Playwright's bundled Chromium 1228, never Chrome.app.
  - Real `page.mouse` down/move/up drags.
- **Processes and ports:** the dev host and the browser were stopped by exact PID. Port 5176 and the owner's userData were not touched.

| # | Check | Result | Screenshot |
|---|---|---|---|
| 1 | Enable Apply to Jobs; drag Job Applications to the top of Custom | Pass: `custom: tasks-job-application, custom` | `30-gaps-drag-job-top.png` |
| 2 | Disable the plugin, then move other pages (Manage pages into Administration, Memory above Inbox, Slides above Docs) | Pass; the stored order still lists `tasks-job-application` first in Custom | n/a |
| 3 | Re-enable the plugin | Pass: Job Applications is back first in Custom, above Manage pages (checked twice) | `31-gaps-job-back-after-reenable.png` |
| 4 | Slow drag of Schedules (last in Work) down across the OFFICE heading and back to the exact start | Pass: enters Office about halfway across the heading, returns at the same point; drop at the start changes nothing and does not navigate | `32-…`, `33-…` |
| 5 | The same upward: Docs across the OFFICE heading into Work and back | Pass: symmetric thresholds, no change, no navigation | n/a |
| 6 | Cross-group moves in both directions (Manage pages: Custom ↔ Administration) | Pass after the loop fix; before it, moving down into Custom blanked the page | n/a |
| 7 | Drag the WORK heading below OFFICE | Pass: office, work, tasks, … | `34-gaps-work-below-office.png` |
| 8 | Drop Memory on the collapsed TASKS heading | Pass: TASKS outlined (`data-drop="inside"`); stored as first in Tasks, which stays collapsed | `35-gaps-drop-on-collapsed.png` |
| 9 | CSS: no stale drop line while a collapsed group is the target, including after crossing the open Work section (Slides → Tasks) | Pass: the dragged row's `::before` has `display: none` while hovering; Escape then cancels | `36-gaps-no-stale-line.png` |
| 10 | Plain click on Docs after the drags | Pass: `#/office-docs` | n/a |
| 11 | Keyboard drag: Space on Inbox, ArrowDown, Space | Pass: "Moved Inbox." | n/a |

### Notes

- **Unknown ids accumulate.** With the default (keep), the stored order keeps ids of removed plugins indefinitely. An app that wants to clean up can call `applySortableCommand(..., { prune: true })`, or reset.
- **An existing item saved under an unknown group** shows in its default group. Its first move then saves it there, so it does not follow that group back. DIFM's sections are a fixed list, so this does not come up in DIFM.
- **Not tested:** Electron, touch on a real device, and auto-scroll during a cross-group drag. The snapshot relies on dnd-kit's scroll-following rects, which have not been checked with a scrolled list.
