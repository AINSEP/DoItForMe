import type { SidebarMove, SidebarSection } from '../../contracts/sidebar.ts';
import type { sidebarLayout } from './sidebar-layout.ts';

export type SidebarGroups = ReturnType<typeof sidebarLayout>['visible'];
export type SidebarRow = { kind: 'section'; section: SidebarSection }
  | { kind: 'item'; section: SidebarSection; item: string };
type Direction = -1 | 1;

function itemStep(groups: SidebarGroups, groupIndex: number, itemIndex: number, direction: Direction): SidebarMove | undefined {
  const group = groups[groupIndex];
  const item = group?.items[itemIndex];
  if (!item) return;
  const position = direction < 0 ? 'before' : 'after';
  const sibling = group.items[itemIndex + direction];
  if (sibling) return { kind: 'item', item: item.id, section: group.section, anchor: sibling.id, position };
  const neighbor = groups[groupIndex + direction];
  if (!neighbor) return;
  const anchor = direction < 0 ? neighbor.items.at(-1)?.id : neighbor.items[0]?.id;
  return { kind: 'item', item: item.id, section: neighbor.section, anchor, position: direction < 0 ? 'after' : 'before' };
}

/** The move one step up or down from a row, crossing into the neighboring section at the ends. */
export function sidebarStep(groups: SidebarGroups, row: SidebarRow, direction: Direction): SidebarMove | undefined {
  const groupIndex = groups.findIndex(({ section }) => section === row.section);
  if (row.kind === 'item') return itemStep(groups, groupIndex, groups[groupIndex]?.items.findIndex(({ id }) => id === row.item) ?? -1, direction);
  const neighbor = groups[groupIndex + direction];
  if (groupIndex < 0 || !neighbor) return;
  return { kind: 'section', section: row.section, anchor: neighbor.section, position: direction < 0 ? 'before' : 'after' };
}

/** Moves that put a page at the end of every other section. */
export function sectionTargets(groups: SidebarGroups, row: Extract<SidebarRow, { kind: 'item' }>) {
  return groups.filter(({ section }) => section !== row.section).map(({ section, label }) => ({
    section, label, move: { kind: 'item', item: row.item, section } satisfies SidebarMove,
  }));
}

export function sidebarRowKey(row: SidebarRow) {
  return row.kind === 'section' ? `section:${row.section}` : `item:${row.item}`;
}
