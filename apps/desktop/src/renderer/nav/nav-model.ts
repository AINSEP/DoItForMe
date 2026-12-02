/**
 * @file The sidebar nav model: `buildNav` over a panels array, plus hash-route lookup.
 *
 * Framework-free so it is unit-tested under plain Node. Takes the panels as an argument (never
 * imports them) because the panel list will come from `app.db` later.
 */
import { buildNav, type AdminPanel } from '@jini-ai/admin/core';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';

export interface NavModel<T> {
  readonly panels: readonly AdminPanel<T>[];
  readonly groups: readonly AdminNavGroup[];
  readonly defaultPanelId: string;
}

/**
 * Builds the grouped, ordered sidebar from `panels`. Groups keep first-registration order with
 * the ungrouped (top) row first; items sort by `nav.order`. Throws if the default is missing,
 * since every unknown route falls back to it.
 */
export function createNavModel<T>(
  { panels, defaultPanelId }: { panels: readonly AdminPanel<T>[]; defaultPanelId: string },
): NavModel<T> {
  if (!panels.some((panel) => panel.id === defaultPanelId)) {
    throw new Error(`Default panel "${defaultPanelId}" is not in the panel list.`);
  }
  return { panels, groups: buildNav({ panels }, { defaultPanelId }), defaultPanelId };
}

/** `#/skills` -> `skills`. Empty, malformed, or unknown routes resolve to the default panel. */
export function panelIdFromHash<T>({ model, hash, aliases }: { model: NavModel<T>; hash: string; aliases?: ReadonlyMap<string, string> }): string {
  const route = hash.replace(/^#\/?/, '').split('?')[0] ?? '';
  const key = route.startsWith('plugin/') ? route : route.split('/')[0] ?? '';
  const id = aliases?.get(key) ?? key;
  return model.panels.some((panel) => panel.id === id) ? id : model.defaultPanelId;
}

/** The panel for `id`, or the default panel when `id` is unknown. */
export function findPanel<T>({ model, id }: { model: NavModel<T>; id: string }): AdminPanel<T> {
  const panel = model.panels.find((p) => p.id === id) ?? model.panels.find((p) => p.id === model.defaultPanelId);
  if (!panel) throw new Error('Nav model has no default panel.');
  return panel;
}
