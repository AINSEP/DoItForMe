import type { ContextEntity, DashboardSummary, LibraryFilters, NavigationLayout } from '@difm/contracts';

export const pageContextAttributes = {
  entity: 'data-difm-context-entity', selected: 'data-difm-context-selected',
  tab: 'data-difm-context-tab', filters: 'data-difm-context-filters', dashboard: 'data-difm-context-dashboard',
  navigation: 'data-difm-context-navigation', folderTree: 'data-difm-context-folder-tree',
} as const;

export function pageEntity(entity: ContextEntity, selected = false) {
  return { [pageContextAttributes.entity]: JSON.stringify(entity), ...(selected ? { [pageContextAttributes.selected]: '' } : {}) };
}

export const pageTab = (tab: string) => ({ [pageContextAttributes.tab]: tab });
export const pageLibraryFilters = (filters: LibraryFilters) => ({ [pageContextAttributes.filters]: JSON.stringify(filters) });
export const pageDashboard = (summary: DashboardSummary) => ({ [pageContextAttributes.dashboard]: JSON.stringify(summary) });
export const pageNavigation = (layout: NavigationLayout) => ({ [pageContextAttributes.navigation]: JSON.stringify(layout) });
export const pageFolderTree = (preferredWidth: number) => ({ [pageContextAttributes.folderTree]: preferredWidth });
