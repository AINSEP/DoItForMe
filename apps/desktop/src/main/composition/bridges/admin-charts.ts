import type { DatabaseSync } from 'node:sqlite';
import { createPlaygroundCanvas, createSavedCharts } from '@difm/admin/adapters';
import { viewChart } from '../../../contracts/view-catalog.ts';
import type { ViewStore } from './views-storage.ts';

function showInView(views: ViewStore, id: string, chart: ReturnType<typeof viewChart.parse>) {
  // A trashed or deleted view is left as it is, so it cannot block the chart edit.
  if (!views.list().some((page) => page.id === id)) return;
  const { view } = views.get({ id });
  const node = view.spec.nodes.find((item) => item.id === 'chart' && item.component === 'Chart');
  if (!node) return;
  const props = viewChart.parse({ ...chart, title: node.props['title'] });
  views.patch({ id, revision: view.revision }, [{ op: 'putNode', node: { ...node, props } }]);
}

export function bindAdminCharts({ views, ...ports }: { db: DatabaseSync; changed: () => void; newId: () => string; views: ViewStore }) {
  return createSavedCharts({ ...ports, views: {
    pinExisting: (id) => {
      const { revision } = views.get({ id }).view;
      views.mark({ id, revision }, true);
    },
    createPinned: (title, chart) => views.create({ draft: { spec: { title, root: 'chart',
      nodes: [{ id: 'chart', component: 'Chart', props: viewChart.parse({ ...chart, title }) }] }, bindings: [], params: {} },
    saved: true, pinned: true }),
    show: (id, chart) => showInView(views, id, chart),
  } });
}

/** The Playground canvas store, sharing the saved-charts store so a card can be saved and reopened. */
export function bindPlaygroundCanvas({ db, changed, newId }: { db: DatabaseSync; changed: () => void; newId: () => string },
  charts: ReturnType<typeof bindAdminCharts>) {
  return createPlaygroundCanvas({ db, changed, newId, charts });
}
