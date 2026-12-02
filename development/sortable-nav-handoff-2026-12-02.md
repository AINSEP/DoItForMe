# sortable-nav handoff (2026-12-02)

Branch `claude/nav-dnd`. The previous agent stopped at its context limit. This file is the brief for the next agent.

## State

- `d84af07` is the DIFM-only sidebar drag and drop. It uses hand-rolled pointer code and passed gates and the full hand-check (`development/nav-dnd-2026-12-02.md`). It still runs DIFM today.
- This commit starts `packages/sortable-nav` (`@difm/sortable-nav`), which replaces that code with a reusable package on dnd-kit:
  - **Done: the DOM-free core.** `src/core/order.ts`:
    - versioned `SortableOrder { version: 1, groups: [{ id, items }] }`
    - `parseSortableOrder`
    - `mergeSortableOrder`: new ids keep their default spot, missing ids are dropped, and an item moved across groups stays in its new group
    - `addDefaultIds`, `toSortableOrder`, `sameGroups`
  - **Done:** `src/core/commands.ts`:
    - commands `move-group`, `move-item` and `reset`, applied by `applySortableCommand`
    - `stepSortableCommand` (Move up/down)
    - `itemGroupCommands` (Move to group)
    - handles `group:<id>` / `item:<id>` with `sortableHandle`, `parseSortableHandle` and `describeSortable`
  - **Done:** `src/core/drop.ts`: `previewItemMove` (cross-group preview during a drag, closed groups skipped) and `dropCommand` (drop → one command, or nothing when unchanged; dropping on a closed group puts the item first in it).
  - **Done:** `tsconfig.core.json` checks the core with `lib: ["ES2023"]` only, which proves it has no DOM types. ESLint blocks react and @dnd-kit imports in the core and the root export. Complexity is ≤10 and functions are ≤50 lines.
  - `npm run typecheck` and `npm run build` in the package pass. Full `npm run gates` was **not** re-run after this commit.
  - dnd-kit is pinned exactly and MIT (checked with `npm view`): `@dnd-kit/core` 6.3.1, `@dnd-kit/sortable` 10.0.0, `@dnd-kit/utilities` 3.2.2. The package lists them as optional peers plus devDependencies. `apps/desktop` depends on them and on `@difm/sortable-nav`, and its `prebuild:main`/`pretypecheck` scripts build and typecheck the package.

## Remaining

1. **React adapter** in `src/react/`, exported only as `./react` (every @dnd-kit import stays there):
   - **Components:** `<SortableGroups order onOrderChange(next, { command }) label disabled translate useSensorsHook?>`, `<SortableGroup id label header collapsed itemsProps>`, `<SortableItem id label>`.
   - **Children:** `SortableGroups` collects the `SortableGroup` children and their `SortableItem` children, builds the defaults layout from them, merges with `order`, and renders the item elements in the merged order. That works across groups because it keeps a map from item id to element.
   - **dnd-kit setup:** `MouseSensor` with `distance: 5`, `TouchSensor` with `delay: 250, tolerance: 5` (long-press, plus `touch-action: manipulation`), and a `KeyboardSensor` subclass. The subclass is needed because the stock activator ignores keydown unless `event.target === activatorNode`, and the focusable element is the app's own link. Use start `['Space']` only, so Enter still navigates. Add `sortableKeyboardCoordinates`, `verticalListSortingStrategy`, `DragOverlay` for the preview, `MeasuringStrategy.Always`, and the built-in autoScroll.
   - **Collision detection:** a group drag only sees groups (`closestCenter`). An item drag sees items first (`pointerWithin`), then groups, then falls back to `closestCenter` over items.
   - **Drag lifecycle:** `onDragOver` calls `previewItemMove` (closed groups excluded), and `onDragEnd` calls `dropCommand`, then `applySortableCommand`, then `onOrderChange`.
   - **Click after drag:** dnd-kit only calls `stopPropagation` on the click after a drag, so a link still navigates. Add a one-shot capture listener that calls `preventDefault` on that click. Also call `preventDefault` on `dragstart` so native link drag can't take over.
   - **Menu:** port it from `apps/desktop/src/renderer/components/SidebarRowMenu.tsx` (it works: right-click, a "…" `data-part="menu-button"`, Shift+F10 or the Menu key, Alt+Up/Down, submenu, focus return).
   - **Announcements:** an aria-live region, plus dnd-kit `accessibility.announcements`, all through `translate(key, vars)` with English keys.
   - **Styling:** only `jini-sortable-*` classes, `data-part` and `data-handle` attributes, and CSS variables in `src/style.css`.
2. **`useSortableOrder({ port }, { describeError, seed, immediateFirstSave })`** in `react/`:
   - Use the port shape from Jini site-card `use-site-list-prefs.hooks.ts`: `load()`, `save({ next, command })`, and an optional `subscribe(listener)` for outside changes such as AI commands.
   - Return a `ready` flag, so nothing reorders before the saved order arrives.
   - Chain saves, and skip reloads while a save is pending.
3. **DIFM adapters:**
   - **Contract (`contracts/sidebar.ts`):** `sidebarOrder` becomes `z.union([versioned, legacy.transform(migrate)])`. The legacy shape is `{sections, items}`; the migration turns it into `{version: 1, groups}`. Command outputs use the versioned schema only, without a transform.
   - **Layout (`nav/sidebar-layout.ts`):** rewrite on the core. `moveSidebar` maps a `SidebarMove` to a `SortableCommand` and calls `applySortableCommand`.
   - **Commands (`main/commands/sidebar.ts`):** keep `sidebar.list`, `sidebar.move` and `sidebar.reset` unchanged for the AI. Add `handle` to the `sidebar.list` output.
   - **`AppSidebar.tsx`:**
     - Render `SortableGroups`, with a `SortableGroup` per section. The header is DIFM's own `button.cms-group.cms-group-toggle` with a chevron, or a `div.cms-group` in the rail. Each `SortableItem` wraps a one-item `Sidebar.Nav`, which reuses Jini's icon, active state and rail tooltip. Remove the duplicate `cms-section-top-0` id it renders.
     - The port: `load` = `appData.readDisplay().sidebarOrder`, `save` = `changeSidebar` with the request built from the command, `subscribe` = `onDisplayChanged`. Pass `appData` in from `App.tsx`.
     - Pass `translate` so that 'Move to group' → 'Move to section' and 'Reset order' → 'Reset sidebar order'.
   - **Delete:** `sidebar-drag-session.ts`, `sidebar-drop.ts`, `use-sidebar-dnd.ts`, `use-sidebar-order.ts`, `SidebarRowMenu.tsx` and `nav/sidebar-steps.ts`.
4. Write `packages/sortable-nav/README.md` with a usage example, and `development/jini-requests-sortable-nav.md`. The request should propose the API and data-parts for @jini-ai/ui, and ask Jini's `Sidebar.Nav` to export `SidebarItem`/`Icon` or accept `wrapItem`, so a one-item `Sidebar.Nav` per row is no longer needed. Do not edit Jini.
5. **Gates and hand-check:**
   - Run `npm run gates`, then repeat the checks in `development/nav-dnd-2026-12-02.md` in browser mode on port 5201.
   - **Port warnings:** another agent's server uses 5198, and 5176 is off limits.
   - **Scratchpad:** use a unique scratchpad subfolder such as `scratchpad/navdnd/`, because other agents share the scratchpad root. Data dir `scratchpad/navdnd/data-1` holds a legacy-format saved order, which is useful for testing the migration.
   - **Extra checks:** touch long-press, keyboard Space drag, and a Codex "move Studio to the top" chat.
   - Report on each Jini rule: 1 core/adapter split and args shape, 2 styling, 3 commands and handles, 4 versioned order and migration, 5 touch long-press, 6 DOM-free core.
