/**
 * @file The sidebar nav model: `buildNav` over a panels array, plus hash-route lookup.
 *
 * Framework-free so it is unit-tested under plain Node. The panel list is passed in so it
 * can include pages registered at runtime.
 */

// Historical rationale for injecting panels. The model does not require app.db as the source.
/**
 * @file The sidebar nav model: `buildNav` over a panels array, plus hash-route lookup.
 *
 * Framework-free so it is unit-tested under plain Node. Takes the panels as an argument (never
 * imports them) because the panel list will come from `app.db` later.
 */
import { buildNav, type AdminPanel } from '@jini-ai/admin/core';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';
import { readTaskLocation } from '../task-location.ts';
import { STICKIES_PANEL_ID } from './panels.ts';

type NavPanel<T> = AdminPanel<T> & { readonly path?: string };

export interface NavModel<T> {
  readonly panels: readonly NavPanel<T>[];
  readonly groups: readonly AdminNavGroup[];
  readonly defaultPanelId: string;
}

/**
 * Builds the grouped, ordered sidebar from `panels`. Groups keep first-registration order with
 * the ungrouped (top) row first; items sort by `nav.order`. Throws if the default is missing,
 * since every unknown route falls back to it.
 */
export function createNavModel<T>(
  { panels, defaultPanelId }: { panels: readonly NavPanel<T>[]; defaultPanelId: string },
): NavModel<T> {
  if (!panels.some((panel) => panel.id === defaultPanelId)) {
    throw new Error(`Default panel "${defaultPanelId}" is not in the panel list.`);
  }
  const paths = new Map(panels.map(({ id, path }) => [id, path]));
  const groups = buildNav({ panels }, { defaultPanelId }).map((group) => ({
    ...group, items: group.items.map((item) => ({ ...item, href: paths.get(item.id) ?? item.href })),
  }));
  return { panels, groups, defaultPanelId };
}

/** `#/skills` -> `skills`. Empty, malformed, or unknown routes resolve to the default panel. */
export function panelIdFromHash<T>({ model, hash, aliases }: { model: NavModel<T>; hash: string; aliases?: ReadonlyMap<string, string> }): string {
  const route = hash.replace(/^#\/?/, '').split('?')[0] ?? '';
  const key = route.startsWith('plugin/') ? route : route.split('/')[0] ?? '';
  const id = aliases?.get(key) ?? key;
  return model.panels.some((panel) => panel.id === id && !panel.path) ? id : model.defaultPanelId;
}

/** A sidebar destination can represent a tab without replacing its workspace panel. */
export function sidebarActiveId(activeId: string, hash: string): string {
  const task = activeId === 'tasks' ? readTaskLocation(hash) : undefined;
  return task?.panel === 'stickies' && !task.id ? STICKIES_PANEL_ID : activeId;
}

/** The panel for `id`, or the default panel when `id` is unknown. */
export function findPanel<T>({ model, id }: { model: NavModel<T>; id: string }): AdminPanel<T> {
  const panel = model.panels.find((p) => p.id === id) ?? model.panels.find((p) => p.id === model.defaultPanelId);
  if (!panel) throw new Error('Nav model has no default panel.');
  return panel;
}
