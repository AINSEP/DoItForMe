import { z } from 'zod';
import type { ViewSummary } from '../../contracts/views.ts';
import type { DifmPanel } from '../nav/panels.ts';

export const viewsPanelId = 'views';
const viewPrefix = 'view-';
const viewIcon = '<rect x="2" y="3" width="14" height="12" rx="2"/><path d="M2 7h14M7 7v8"/>';
export const viewsPanel: DifmPanel = {
  id: viewsPanelId, description: 'Open and edit saved views.',
  render: { title: 'Views', summary: 'Saved views' },
  nav: { label: 'Views', group: 'Studio', order: 15, icon: viewIcon },
};

export function viewPanels(views: ViewSummary[]): DifmPanel[] {
  return views.filter(({ pinned }) => pinned).map(({ id, title }) => ({
    id: viewPrefix + id, description: title, render: { title, summary: title, savedViewId: id },
    nav: { label: title, group: 'Pinned views', order: 10, icon: viewIcon },
  }));
}

export const viewHash = (id: string, pinned = false) => pinned ? `#/${viewPrefix}${id}` : `#/${viewsPanelId}?view=${id}`;

function validId(input: unknown) {
  return z.uuid().safeParse(input).data;
}

export function currentViewId() {
  const [panel, search] = location.hash.replace(/^#\/?/u, '').split('?');
  return panel === viewsPanelId ? validId(new URLSearchParams(search).get('view'))
    : panel?.startsWith(viewPrefix) ? validId(panel.slice(viewPrefix.length)) : undefined;
}
