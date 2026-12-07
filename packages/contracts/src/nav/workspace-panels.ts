import type { PluginPageEntry } from '../plugin-page.ts';
import type { ListedTaskType } from '../tasks.ts';
import { customPanel, pluginPagePanels, viewPanels, viewsPanel, type NavSavedView } from './views.ts';
import { taskTypePanels } from './panels.ts';
import type { DifmPanel } from './panel.ts';

export function workspacePanels(base: readonly DifmPanel[], types: readonly ListedTaskType[], views?: {
  saved: readonly NavSavedView[]; plugins: PluginPageEntry[];
}): DifmPanel[] {
  const tasks = taskTypePanels({ types });
  if (!views) return [...base, ...tasks];
  return [...base, viewsPanel, customPanel, ...tasks, ...viewPanels(views.saved), ...pluginPagePanels(views.plugins)];
}
