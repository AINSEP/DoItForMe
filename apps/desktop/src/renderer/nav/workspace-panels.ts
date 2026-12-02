import type { PluginPageEntry } from '../../contracts/plugin-ui.ts';
import type { ListedTaskType } from '../../contracts/tasks.ts';
import type { ViewSummary } from '../../contracts/views.ts';
import { customPanel, pluginPagePanels, viewPanels, viewsPanel } from '../views/routes.ts';
import { taskTypePanels, type DifmPanel } from './panels.ts';

export function workspacePanels(base: readonly DifmPanel[], types: readonly ListedTaskType[], views?: {
  saved: ViewSummary[]; plugins: PluginPageEntry[];
}): DifmPanel[] {
  const tasks = taskTypePanels({ types });
  if (!views) return [...base, ...tasks];
  return [...base, viewsPanel, customPanel, ...tasks, ...viewPanels(views.saved), ...pluginPagePanels(views.plugins)];
}
