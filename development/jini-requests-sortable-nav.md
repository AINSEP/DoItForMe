# Jini request: sortable nav in @jini-ai/ui (2026-12-02)

DIFM has a reusable drag-to-reorder package, `packages/sortable-nav` (`@difm/sortable-nav`), written so Jini's maintainer can lift it into `@jini-ai/ui` after 0.7.5. DIFM does not edit Jini. This file proposes the API and lists what Jini would need to change. Usage is in `packages/sortable-nav/README.md`.

## Proposed API

**Core** (`@jini-ai/ui/sortable` or `@jini-ai/core`), DOM-free:
- **Types:** `SortableOrder { version: 1, groups: { id, items }[] }`, `SortableLayout` and `SortableCommand`. The commands are `move-group`, `move-item` and `reset`.
- **Order:**
  - `parseSortableOrder({ stored })`
  - `mergeSortableOrder({ saved, defaults }, { keepUnknown })`
  - `addDefaultIds`, `toSortableOrder` and `sameGroups`
- **Commands:**
  - `applySortableCommand({ order, defaults, command }, { prune })`, which throws `SortableCommandError`. Unknown ids are kept in place unless `prune` is set
  - `stepSortableCommand` (Move up and Move down) and `itemGroupCommands` (Move to group)
- **Drag:** `previewItemMove` and `dropCommand`.
- **Agent handles:**
  - `sortableHandle` and `parseSortableHandle` (`group:<id>`, `item:<id>`)
  - `describeSortable`

**React adapter** (`@jini-ai/ui/sortable/react`), headless, on dnd-kit (MIT, pinned 6.3.1, 10.0.0 and 3.2.2):
- **Components:**
  - `<SortableGroups order onOrderChange(next, { command }) label disabled translate useSensorsHook className>`
  - `<SortableGroup id label header collapsed className itemsProps>`
  - `<SortableItem id label className>`
- **Hook:** `useSortableOrder({ port: { load, save({ next, command }), subscribe? } }, { describeError, seed, immediateFirstSave })` returns `{ order, ready, onOrderChange, loadError, saveError }`.
- **Sensors:** `useSortableSensors`, `RowMouseSensor`, `RowTouchSensor` and `RowKeyboardSensor`.
- **Collision:** `createSortableCollision()` (one per `DndContext`; `reset()` on drag start) and `sortableKeyboardCoordinates`.
- **Strings:** `englishTranslate` and `SORTABLE_TRANSLATION_KEYS`.

**Styling hooks:**
- **Classes:** `jini-sortable-*` only.
- **`data-part`:** `root`, `group`, `header`, `items`, `item`, `menu-button`, `menu`, `preview`, `preview-icon`, `preview-label` and `status`.
- **`data-handle`:** `group:<id>` and `item:<id>`.
- **State:** `data-dragging`, `data-collapsed`, `data-drop="inside"` and `data-disabled`.
- **Custom properties:** `--jini-sortable-accent`, `-surface`, `-text`, `-muted`, `-hover`, `-border`, `-radius`, `-shadow`, `-menu-inset` and `-header-menu-inset`. Each has a system-color fallback. Hosts set them on `:root`, because the menu and preview are portaled.

## How each Jini rule is met

1. **Core and adapter split, args shape.**
   - The core is in `src/core/` and the root export. The adapter is only in `./react`.
   - ESLint `no-restricted-imports` blocks `react`, `react-dom` and `@dnd-kit/*` in the core and the root export.
   - Core functions take `({ required }, { optional })`.
   - The hook follows the site-card port shape from `use-site-list-prefs.hooks.ts`: `load`, then `save`, with `ready`, `describeError`, `seed` and `immediateFirstSave`.
2. **Styling.**
   - The adapter is headless and renders the host's own heading and row elements unchanged.
   - It adds only `jini-sortable-*` classes, `data-part` and `data-handle`.
   - `style.css` is optional and themed through custom properties.
3. **Commands and handles.**
   - Every change is one `SortableCommand`, whether it comes from a pointer drop, a touch drop, a keyboard drop, the menu, Alt+Arrow or an agent.
   - `onOrderChange` gets both the new order and the command, so a host can replay the command through its registry. DIFM routes UI changes through its existing `sidebar.move` and `sidebar.reset` commands.
   - `sidebar.list` now returns `group:`/`item:` handles.
4. **Versioned order and migration.**
   - The order is stored as `{ version: 1, groups }`.
   - `parseSortableOrder` is lenient: anything unreadable becomes the defaults.
   - DIFM's contract reads either format: `z.union([versioned, legacy.transform(migrate)])`. The old `{ sections, items }` order is migrated on read, and command outputs use the versioned schema only.
   - The migration was checked on a copy of a real old-format profile.
5. **Touch long-press.**
   - Touch drags start after a 250 ms long-press with a 5 px tolerance, with `touch-action: manipulation` on rows, so a quick swipe still scrolls.
   - The context menu is ignored while a drag is active.
6. **DOM-free core.**
   - `tsconfig.core.json` typechecks the core with `lib: ["ES2023"]` and no DOM types.
   - DIFM's main process (`main/commands/sidebar.ts`) runs the same core.

## What Jini's `Sidebar` would need

- **The problem:** DIFM renders one single-row `Sidebar.Nav` per page inside each `SortableItem`, so Jini still draws the icon, the active state and the rail tooltip. This costs a `.cms-section` wrapper per row, and every row's panel gets the same generated id (`cms-section-top-0`), which DIFM strips after render.
- **Request:** do one of the following, so a host can wrap each row without these workarounds:
  - Export `SidebarItem` (the `NavItemRow` link with the icon, active state, `aria-current` and the rail tooltip) and `Icon` from `@jini-ai/admin/react`.
  - Or add `wrapItem?: (row: ReactNode, item: AdminNavItem) => ReactNode` to `Sidebar.Nav`. This would differ from `renderItem`, which replaces the row entirely.
- **Optional:** add `renderGroupHeading?: (heading: ReactNode, group) => ReactNode` to `Sidebar.Nav`, so the collapsible heading button and its chevron need not be copied into the host.
- **Optional:** add a stable panel id prefix (for example `idPrefix`) to `Sidebar.Nav`. The generated `cms-section-*` ids collide when headings translate to the same ASCII letters, and DIFM rewrites them today.
