import type { AdminNavGroup, AdminNavItem } from '@jini-ai/core/contracts/site/nav';
import { sidebarSectionByLabel, sidebarSectionLabels, type SidebarMove, type SidebarOrder, type SidebarSection } from '../../contracts/sidebar.ts';

type ItemLists = SidebarOrder['items'];
type NamedGroup = AdminNavGroup & { section: SidebarSection; label: string };

function namedGroups(groups: readonly AdminNavGroup[]): NamedGroup[] {
  return groups.flatMap((group) => {
    const { label } = group;
    const section = label && sidebarSectionByLabel.get(label);
    return label && section ? [{ ...group, section, label }] : [];
  });
}

// Insert new defaults beside their closest default neighbor while preserving the saved sequence.
function addDefaults<T>(saved: readonly T[], defaults: readonly T[]): T[] {
  const order = [...new Set(saved)];
  for (const [index, id] of defaults.entries()) {
    if (order.includes(id)) continue;
    const previous = defaults.slice(0, index).findLast((candidate) => order.includes(candidate));
    const next = defaults.slice(index + 1).find((candidate) => order.includes(candidate));
    const insert = previous !== undefined ? order.indexOf(previous) + 1 : next !== undefined ? order.indexOf(next) : order.length;
    order.splice(insert, 0, id);
  }
  return order;
}

function resolveOrder(groups: NamedGroup[], saved: SidebarOrder): SidebarOrder {
  const sections = addDefaults(saved.sections, groups.map(({ section }) => section));
  for (const section of Object.keys(saved.items) as SidebarSection[]) {
    if (!sections.includes(section)) sections.push(section);
  }
  const seen = new Set<string>();
  const items: ItemLists = {};
  // Retain saved positions for unavailable pages, including disabled plugins.
  for (const section of sections) {
    items[section] = (saved.items[section] ?? []).filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }
  for (const { section, items: defaults } of groups) {
    const current = items[section] ?? [];
    items[section] = addDefaults(current, defaults.map(({ id }) => id).filter((id) => current.includes(id) || !seen.has(id)));
  }
  return { sections, items };
}

export function sidebarLayout(groups: readonly AdminNavGroup[], saved: SidebarOrder) {
  const defaults = namedGroups(groups);
  const order = resolveOrder(defaults, saved);
  const labels = new Map(defaults.map(({ section, label }) => [section, label]));
  const items = new Map(defaults.flatMap((group) => group.items.map((item) => [item.id, item] as const)));
  const visible = order.sections.flatMap((section): NamedGroup[] => {
    const rows = visibleItems(order.items[section], items);
    const label = labels.get(section);
    return label || rows.length ? [{ section, label: label ?? sidebarSectionLabels[section], items: rows }] : [];
  });
  return { fixed: groups.filter(({ label }) => !label || !sidebarSectionByLabel.has(label)), visible, order };
}

function visibleItems(ids: string[] = [], items: Map<string, AdminNavItem>) {
  return ids.flatMap((id) => {
    const item = items.get(id);
    return item ? [item] : [];
  });
}

function insertNear<T>(list: readonly T[], id: T, anchor: T | undefined, position: 'before' | 'after'): T[] {
  if (id === anchor) return [...list];
  const remaining = list.filter((entry) => entry !== id);
  const index = anchor === undefined ? remaining.length : remaining.indexOf(anchor) + Number(position === 'after');
  remaining.splice(index, 0, id);
  return remaining;
}

export function moveSidebar(groups: readonly AdminNavGroup[], saved: SidebarOrder, move: SidebarMove): SidebarOrder {
  const { visible, order } = sidebarLayout(groups, saved);
  const target = visible.find(({ section }) => section === move.section);
  if (!target) throw new Error('This sidebar section is unavailable.');
  if (move.kind === 'section') {
    if (!visible.some(({ section }) => section === move.anchor)) throw new Error('The target sidebar section is unavailable.');
    return { ...saved, sections: insertNear(order.sections, move.section, move.anchor, move.position) };
  }
  return moveItem(saved, order, visible, target, move);
}

function moveItem(saved: SidebarOrder, order: SidebarOrder, visible: NamedGroup[], target: NamedGroup, { item, anchor, position = 'after' }: Extract<SidebarMove, { kind: 'item' }>) {
  const source = visible.find((group) => group.items.some(({ id }) => id === item));
  if (!source || (anchor && !target.items.some(({ id }) => id === anchor))) throw new Error('This sidebar item is unavailable.');
  const items = { ...saved.items };
  const sourceOrder = items[source.section];
  if (source.section !== target.section && sourceOrder) {
    items[source.section] = sourceOrder.filter((id) => id !== item);
  }
  items[target.section] = insertNear(order.items[target.section] ?? [], item, anchor, position);
  return { ...saved, items };
}
