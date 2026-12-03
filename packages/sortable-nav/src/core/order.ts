/**
 * @file The saved order of groups and their items, and how it combines with the groups and items an
 * app has right now. Plain data only: no React, no DOM, so any renderer or an agent can use it.
 */

export const SORTABLE_ORDER_VERSION = 1;

/** One group and its item ids, in order. */
export interface SortableGroupOrder {
  readonly id: string;
  readonly items: readonly string[];
}

/** What an app stores. `version` lets a later format migrate this one. */
export interface SortableOrder {
  readonly version: typeof SORTABLE_ORDER_VERSION;
  readonly groups: readonly SortableGroupOrder[];
}

/** The groups and items that exist now, in their default order. */
export type SortableLayout = readonly SortableGroupOrder[];

export function emptySortableOrder(): SortableOrder {
  return { version: SORTABLE_ORDER_VERSION, groups: [] };
}

const isIdList = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === 'string');

function parseGroup(value: unknown): SortableGroupOrder[] {
  if (typeof value !== 'object' || value === null) return [];
  const { id, items } = value as { id?: unknown; items?: unknown };
  return typeof id === 'string' && isIdList(items) ? [{ id, items }] : [];
}

/**
 * Reads a stored order leniently: anything unreadable becomes the empty order (the defaults), and
 * malformed groups are skipped rather than failing the whole order.
 * @complexity O(n) in the stored entries.
 */
export function parseSortableOrder({ stored }: { stored: unknown }, _optional: Record<string, never> = {}): SortableOrder {
  if (typeof stored !== 'object' || stored === null) return emptySortableOrder();
  const { version, groups } = stored as { version?: unknown; groups?: unknown };
  if (version !== SORTABLE_ORDER_VERSION || !Array.isArray(groups)) return emptySortableOrder();
  return { version: SORTABLE_ORDER_VERSION, groups: groups.flatMap(parseGroup) };
}

/**
 * Keeps the saved sequence and adds every default id that is missing beside its closest default
 * neighbor, so a new item lands where it would be by default rather than at the end.
 * @complexity O(n²) in the ids; lists are short.
 */
export function addDefaultIds({ saved, defaults }: { saved: readonly string[]; defaults: readonly string[] }, _optional: Record<string, never> = {}): string[] {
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

/** Each existing item's saved group: the first existing group that lists it. */
function savedHomes(saved: SortableOrder, defaults: SortableLayout) {
  const groups = new Set(defaults.map(({ id }) => id));
  const items = new Set(defaults.flatMap((group) => group.items));
  const homes = new Map<string, string>();
  for (const group of saved.groups) {
    if (!groups.has(group.id)) continue;
    for (const item of group.items) if (items.has(item) && !homes.has(item)) homes.set(item, group.id);
  }
  return homes;
}

/**
 * The order to show: the saved order applied to what exists now. Saved groups and items that no
 * longer exist are dropped; new ones keep their default spot; an item the person moved to another
 * group stays there.
 * @complexity O(n²) in the ids.
 */
export function mergeSortableOrder({ saved, defaults }: { saved: SortableOrder; defaults: SortableLayout }, _optional: Record<string, never> = {}): SortableGroupOrder[] {
  const homes = savedHomes(saved, defaults);
  const existing = new Set(defaults.map(({ id }) => id));
  const groupIds = addDefaultIds({ saved: saved.groups.map(({ id }) => id).filter((id) => existing.has(id)), defaults: defaults.map(({ id }) => id) });
  return groupIds.map((id) => {
    const kept = saved.groups.filter((group) => group.id === id).flatMap((group) => group.items).filter((item) => homes.get(item) === id);
    const fresh = (defaults.find((group) => group.id === id)?.items ?? []).filter((item) => (homes.get(item) ?? id) === id);
    return { id, items: addDefaultIds({ saved: kept, defaults: fresh }) };
  });
}

/** The storable form of a merged order. */
export function toSortableOrder({ groups }: { groups: readonly SortableGroupOrder[] }, _optional: Record<string, never> = {}): SortableOrder {
  return { version: SORTABLE_ORDER_VERSION, groups: groups.map(({ id, items }) => ({ id, items: [...items] })) };
}

export function sameGroups({ a, b }: { a: readonly SortableGroupOrder[]; b: readonly SortableGroupOrder[] }, _optional: Record<string, never> = {}): boolean {
  return a.length === b.length && a.every((group, index) => {
    const other = b[index];
    return other !== undefined && other.id === group.id && other.items.length === group.items.length
      && group.items.every((item, row) => other.items[row] === item);
  });
}
