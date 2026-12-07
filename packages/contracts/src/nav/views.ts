import { QueryParams } from '../query-params.ts';
import { pluginPageRoute } from '../plugin-page.ts';
import { sidebarSectionLabels } from '../sidebar.ts';
import { z } from 'zod';
import type { PluginPageEntry } from '../plugin-page.ts';
import type { DifmPanel } from './panel.ts';

export const viewsPanelId = 'views';
export const customPanelId = 'custom';
const customGroup = sidebarSectionLabels.custom;
const viewPrefix = 'view-';
const viewIcon = '<rect x="2" y="3" width="14" height="12" rx="2"/><path d="M2 7h14M7 7v8"/>';
export const viewsPanel: DifmPanel = {
  id: viewsPanelId, description: 'Open and edit saved views.',
  render: { title: 'Views', summary: 'Saved views' },
  nav: { label: 'Views', group: 'Studio', order: 15, icon: viewIcon },
};

export const customPanel: DifmPanel = {
  id: customPanelId, description: 'Manage saved pages and browse templates.',
  render: { title: 'Custom', summary: 'Saved pages and templates' },
  nav: { label: 'Manage pages', group: customGroup, order: 0, icon: viewIcon },
};

export function pluginPagePanels(pages: PluginPageEntry[]): DifmPanel[] {
  return pages.map((page) => ({
    id: `plugin/${page.pluginId}/${page.routeKey}`, description: page.description,
    render: { title: page.title, summary: page.description, pluginPage: page },
    nav: { label: page.nav.label, group: customGroup, order: 10_000 + page.nav.order, icon: viewIcon },
  }));
}

export type NavSavedView = { id: string; title: string; pinOrder: number; pinned: boolean };

export function viewPanels(views: readonly NavSavedView[]): DifmPanel[] {
  return views.map(({ id, title, pinOrder, pinned }) => ({
    id: viewPrefix + id, description: title, render: { title, summary: title, savedViewId: id },
    ...(pinned ? { nav: { label: title, group: customGroup, order: pinOrder, icon: viewIcon } } : {}),
  }));
}

export const viewHash = (id: string, pinned = false) => pinned ? `#/${viewPrefix}${id}` : `#/${viewsPanelId}?view=${id}`;

function validId(input: unknown) {
  return z.uuid().safeParse(input).data;
}

export function viewIdFromHash(hash: string) {
  const [panel, search] = hash.replace(/^#\/?/u, '').split('?');
  return panel === viewsPanelId ? validId(new QueryParams(search).get('view'))
    : panel?.startsWith(viewPrefix) ? validId(panel.slice(viewPrefix.length)) : undefined;
}

export function isSavedPageRoute(route: string) {
  return route.startsWith(viewPrefix) && Boolean(validId(route.slice(viewPrefix.length)));
}

export function isWorkspacePageRoute(route: string) {
  return isSavedPageRoute(route) || pluginPageRoute.safeParse(route).success;
}

export function fallbackViewPanel(id: string): DifmPanel | undefined {
  if (pluginPageRoute.safeParse(id).success) return { id, description: 'Review plugin page access', render: { title: 'Plugin page', summary: '' } };
  if (isSavedPageRoute(id)) return { id, description: 'Open a saved page', render: { title: 'Page', summary: '', savedViewId: id.slice(viewPrefix.length) } };
}
