# @difm/sortable-nav

Reorderable groups of items, such as sidebar sections and their pages. The package has two parts:

- **`@difm/sortable-nav`**: a DOM-free core. It holds the versioned order model, merges a saved order with the groups and items that exist now, and defines moves as plain commands with agent handles. It has no React, DOM or dnd-kit dependency, so a main process, a command registry or an AI agent can use it.
- **`@difm/sortable-nav/react`**: a headless React adapter built on [dnd-kit](https://dndkit.com) (`@dnd-kit/core` 6.3.1, `@dnd-kit/sortable` 10.0.0, `@dnd-kit/utilities` 3.2.2, all MIT). Every dnd-kit import is under this subpath.
- **`@difm/sortable-nav/style.css`**: optional base styles.

It is written to move into `@jini-ai/ui`. See `development/jini-requests-sortable-nav.md`.

## Core

```ts
import { applySortableCommand, mergeSortableOrder, parseSortableOrder, describeSortable } from '@difm/sortable-nav';

const defaults = [{ id: 'work', items: ['inbox', 'notes'] }, { id: 'office', items: ['docs'] }];
const saved = parseSortableOrder({ stored: JSON.parse(raw) });     // { version: 1, groups } or the empty order
const shown = mergeSortableOrder({ saved, defaults });              // new ids keep their default spot
const next = applySortableCommand({ order: saved, defaults, command: { type: 'move-item', item: 'notes', group: 'office', anchor: 'docs', position: 'before' } });
describeSortable({ groups: shown });                                // ids plus handles: group:work, item:inbox
```

The commands are `move-group`, `move-item` and `reset`. `stepSortableCommand` gives Move up and Move down, `itemGroupCommands` gives Move to group, and `previewItemMove` and `dropCommand` turn a drag into a preview and then one command. A command that names something missing throws `SortableCommandError`.

### Unknown ids

A saved order can name groups and items that do not exist now, such as the page of a disabled plugin.

- **Shown order:** `mergeSortableOrder` leaves them out. Pass `{ keepUnknown: true }` to get them too, in their saved spots.
- **Saving:** `applySortableCommand` keeps them in the order it returns, hidden and in place, so a page that comes back returns to its spot. A command can only name ids that exist now, and a move only changes the moved id's place, so hidden ids never decide where it lands. A reset clears them.
- **Pruning:** pass `{ prune: true }` to `applySortableCommand` to drop them instead.

## React

```tsx
import { SortableGroup, SortableGroups, SortableItem, useSortableOrder, type SortableOrderPort } from '@difm/sortable-nav/react';
import '@difm/sortable-nav/style.css';

const port: SortableOrderPort = {
  load: () => api.readOrder(),                              // unknown; parsed leniently
  save: ({ next, command }) => api.saveOrder(next),         // or replay `command` through your command registry
  subscribe: (listener) => api.onOrderChanged(listener),    // outside changes, such as an agent's
};

function Nav({ sections }: { sections: Section[] }) {
  const saved = useSortableOrder({ port });
  if (!saved.ready) return null;                            // nothing reorders under the person
  return (
    <SortableGroups order={saved.order} onOrderChange={saved.onOrderChange} label="Sections" translate={t}>
      {sections.map((section) => (
        <SortableGroup key={section.id} id={section.id} label={section.label} collapsed={!section.open}
          header={<button onClick={section.toggle}>{section.label}</button>}
          itemsProps={{ id: `panel-${section.id}` }}>
          {section.pages.map((page) => (
            <SortableItem key={page.id} id={page.id} label={page.label}>
              <a href={page.href}>{page.label}</a>
            </SortableItem>
          ))}
        </SortableGroup>
      ))}
    </SortableGroups>
  );
}
```

You render the groups and items in their **default** order. `SortableGroups` reads them, merges them with `order`, and renders the same elements in the saved order. An item moved to another group renders inside that group. `onOrderChange(next, { command })` fires once for each committed move.

### Behavior

- **Mouse:** a drag starts after 5 px, so a click still navigates. Ctrl-click, Cmd-click and right-click never start a drag. The click after a drag is cancelled.
- **Touch:** a drag starts after a 250 ms long-press that moves less than 5 px, so a quick swipe still scrolls.
- **Keyboard:** Space on the row's own link or button picks it up. The arrow keys move it, Space or Enter drops it, and Escape cancels. Enter outside a drag still follows the link.
- **Menu:** right-click, the hover "…" button (`data-part="menu-button"`), Shift+F10 or the Menu key opens Move up, Move down, Move to group ▸ and Reset order. Escape returns focus to the row.
- **Shortcuts:** Alt+ArrowUp and Alt+ArrowDown move the focused row one step.
- **Announcements:** dnd-kit's live announcements play during a drag, and a polite status (`data-part="status"`) follows each committed move. Every string goes through `translate(key, vars)`; the keys are English (`SORTABLE_TRANSLATION_KEYS`).
- **Crossing groups:** a dragged item is placed by its top edge against the rows as they would be without it, so it enters the next group halfway across the heading and goes back at the same point. Moving back to where the drag started always restores the starting place. A heading is a drop target of its own only when its group is collapsed or shows no other items.
- **Visuals:** the dragged row stays in the list, dimmed, with a drop line on its top edge, and a floating preview (`data-part="preview"`) follows the pointer. The list auto-scrolls near the edges. A collapsed group an item will drop into gets `data-drop="inside"`.
- **Collapsed groups:** an item dropped on a collapsed group goes first in it.
- **`disabled`:** turns off dragging, the menu and the shortcuts, for example in an icon rail.

### Styling hooks

- **Classes:** `jini-sortable`, `jini-sortable-group`, `jini-sortable-header`, `jini-sortable-item`, `jini-sortable-menu-button`, `jini-sortable-menu`, `jini-sortable-preview` and `jini-sortable-status`.
- **`data-part`:** `root`, `group`, `header`, `items`, `item`, `menu-button`, `menu`, `preview`, `preview-icon`, `preview-label` and `status`.
- **`data-handle`:** `group:<id>` and `item:<id>`.
- **State:** `data-dragging` on the root (`group` or `item`) and on the dragged row; `data-collapsed`, `data-drop="inside"` and `data-disabled`.
- **Custom properties**, set on `:root` because the menu and preview are portaled: `--jini-sortable-accent`, `-surface`, `-text`, `-muted`, `-hover`, `-border`, `-radius`, `-shadow`, `-menu-inset` and `-header-menu-inset`.

### `useSortableOrder({ port }, { describeError, seed, immediateFirstSave })`

The same shape as Jini's site-list prefs hook.

- **Returns:** `{ order, ready, onOrderChange, loadError, saveError }`.
- **Saving:** saves are chained in order. Outside changes reach the hook through `subscribe`. While a save is pending they are skipped, and one reload follows the last save. A failed save reloads the stored order. After a failed first read nothing is saved.
