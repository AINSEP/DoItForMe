import type { AdminNavGroup, AdminNavItem } from '@jini-ai/core/contracts/site/nav';
import { applySortableCommand, mergeSortableOrder, type SortableCommand, type SortableLayout } from '@difm/sortable-nav';
import { sidebarSection, sidebarSectionByLabel, type SidebarMove, type SidebarOrder, type SidebarRequest, type SidebarSection } from '../../contracts/sidebar.ts';

export type NamedGroup = AdminNavGroup & { section: SidebarSection; label: string };

/**
 * Splits the nav into the pinned groups (no known section label, such as Chat) and the sortable
 * sections, both in their default order.
 */
export function sidebarGroups(groups: readonly AdminNavGroup[]) {
  const named = groups.flatMap((group): NamedGroup[] => {
    const section = group.label && sidebarSectionByLabel.get(group.label);
    return group.label && section ? [{ ...group, section, label: group.label }] : [];
  });
  const defaults: SortableLayout = named.map(({ section, items }) => ({ id: section, items: items.map(({ id }) => id) }));
  return { fixed: groups.filter(({ label }) => !label || !sidebarSectionByLabel.has(label)), named, defaults };
}

/** The sections and items in the saved order, as the sidebar shows them. */
export function sidebarLayout(groups: readonly AdminNavGroup[], saved: SidebarOrder) {
  const { fixed, named, defaults } = sidebarGroups(groups);
  const labels = new Map(named.map(({ section, label }) => [section, label]));
  const items = new Map(named.flatMap((group) => group.items.map((item) => [item.id, item] as const)));
  const visible = mergeSortableOrder({ saved, defaults }).flatMap(({ id, items: ids }) => {
    const section = id as SidebarSection;
    const label = labels.get(section);
    return label ? [{ section, label, items: ids.flatMap((item): AdminNavItem[] => {
      const found = items.get(item);
      return found ? [found] : [];
    }) }] : [];
  });
  return { fixed, visible, defaults };
}

/** The sortable command for an AI-facing `sidebar.move`. */
export function sidebarCommand(move: SidebarMove): SortableCommand {
  if (move.kind === 'section') return { type: 'move-group', group: move.section, anchor: move.anchor, position: move.position };
  return { type: 'move-item', item: move.item, group: move.section, anchor: move.anchor, position: move.position ?? 'after' };
}

/** Applies one move to the saved order. Throws when it names a section or item that is not shown. */
export function moveSidebar(groups: readonly AdminNavGroup[], saved: SidebarOrder, move: SidebarMove): SidebarOrder {
  return applySortableCommand({ order: saved, defaults: sidebarGroups(groups).defaults, command: sidebarCommand(move) });
}

/** The `changeSidebar` request that replays a command from the sidebar UI through `sidebar.move` / `sidebar.reset`. */
export function sidebarRequestFor(command: SortableCommand): SidebarRequest {
  if (command.type === 'reset') return { action: 'reset' };
  if (command.type === 'move-group') {
    const { group, anchor, position } = command;
    return { action: 'move', move: { kind: 'section', section: sidebarSection.parse(group), anchor: sidebarSection.parse(anchor), position } };
  }
  const { item, group, anchor, position } = command;
  return { action: 'move', move: { kind: 'item', item, section: sidebarSection.parse(group), anchor, position } };
}
